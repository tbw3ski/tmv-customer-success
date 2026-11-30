import "server-only";
import { prisma } from "@/lib/prisma";
import { sendCoreLoopNudge, sendChannelMessage } from "@/lib/slack";
import { format, startOfDay, endOfDay, addDays } from "date-fns";
import type { User } from "@prisma/client";

/**
 * The core loop's due-today nudge: for every OPEN task whose dueDate falls
 * today, ping the account's sales rep and client partner in their own
 * standing channel (one message per person, not per account — a person with
 * several clients due today gets several messages, not one digest; that
 * matches the "one next step at a time" design). Fires once per task
 * (nudgeSentAt gates it, same convention as the existing owner-nudge path) —
 * "Nudge again" from the app UI can still resend regardless.
 *
 * Deliberately NOT "overdue" — this runs for tasks due *today*, so a next
 * step is never pinged three days after it was already late.
 */
export async function runDueTodayNudges() {
  const now = new Date();
  const dayStart = startOfDay(now);
  const dayEnd = endOfDay(now);
  const dueLabel = "Due today";

  const tasks = await prisma.task.findMany({
    where: {
      status: "OPEN",
      nudgeSentAt: null,
      dueDate: { gte: dayStart, lte: dayEnd },
    },
    include: {
      account: { include: { salesRep: true, clientPartner: true } },
    },
  });

  let sent = 0;
  let skipped = 0;

  for (const task of tasks) {
    const recipients = [task.account.salesRep, task.account.clientPartner].filter(
      (u): u is User => Boolean(u)
    );

    if (recipients.length === 0) {
      skipped++;
      continue;
    }

    // Dedupe: sales rep and client partner can be the same person on some
    // accounts (shouldn't happen given the 5-person constraint, but cheap to guard).
    const seen = new Set<string>();
    let anySent = false;
    let lastResult: { channel: string; ts: string } | null = null;

    for (const person of recipients) {
      if (seen.has(person.id)) continue;
      seen.add(person.id);
      const result = await sendCoreLoopNudge(
        person.personChannelId,
        task.id,
        task.account.name,
        task.title,
        dueLabel
      );
      if (result) {
        anySent = true;
        lastResult = result;
      }
    }

    if (anySent && lastResult) {
      await prisma.task.update({
        where: { id: task.id },
        data: { nudgeSentAt: new Date(), slackChannelId: lastResult.channel, slackMessageTs: lastResult.ts },
      });
      sent++;
    } else {
      skipped++;
    }
  }

  return { tasksDueToday: tasks.length, nudgesSent: sent, skipped };
}

/**
 * Monday-morning weekly look-ahead: one read-only message per person (sales
 * rep or client partner, de-duplicated) listing every OPEN task due in the
 * next 7 days across the accounts where they hold either role. No buttons —
 * this previews the week, it isn't itself a nudge (the due-today job still
 * fires separately when each task actually comes due).
 */
export async function runWeeklyLookAhead() {
  const now = new Date();
  const weekEnd = endOfDay(addDays(now, 7));

  const people = await prisma.user.findMany({
    where: {
      OR: [{ salesRepFor: { some: {} } }, { clientPartnerFor: { some: {} } }],
    },
  });

  let posted = 0;

  for (const person of people) {
    if (!person.personChannelId) continue;

    const tasks = await prisma.task.findMany({
      where: {
        status: "OPEN",
        dueDate: { gte: startOfDay(now), lte: weekEnd },
        account: { OR: [{ salesRepId: person.id }, { clientPartnerId: person.id }] },
      },
      include: { account: true },
      orderBy: { dueDate: "asc" },
    });

    if (tasks.length === 0) continue;

    const lines = tasks.map((t) => `• *${format(t.dueDate, "EEE M/d")}* — ${t.account.name}: ${t.title}`);
    const blocks = [
      { type: "section", text: { type: "mrkdwn", text: `*This week's next steps*\n${lines.join("\n")}` } },
    ];
    await sendChannelMessage(
      person.personChannelId,
      `This week's next steps (${tasks.length})`,
      blocks
    );
    posted++;
  }

  return { peopleChecked: people.length, messagesPosted: posted };
}
