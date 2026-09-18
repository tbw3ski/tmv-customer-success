import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifySlackSignature } from "@/lib/slack";
import { parseZapierSlackMessage } from "@/lib/slack-signal-parser";
import { findBestAccountMatch } from "@/lib/pending-signals-data";

// Slack's "Event Subscriptions Request URL". Subscribed to message.im, it captures
// a freeform reply in a nudge DM thread as an ActivityEntry, closing the loop
// without the owner ever opening the app. Subscribed to message.channels (or
// .groups, for a private channel), it watches the team's own deal-closed /
// placement-made channel and stages what it recognizes as a PendingSignal for
// a human to confirm — see src/lib/slack-signal-parser.ts and
// src/lib/actions/pending-signal-actions.ts. Inert (401) until
// SLACK_SIGNING_SECRET is set, same as the interactions route.
export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-slack-signature");
  const timestamp = request.headers.get("x-slack-request-timestamp");

  if (!verifySlackSignature(rawBody, timestamp, signature)) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const body = JSON.parse(rawBody);

  // One-time handshake Slack performs when you first save this URL in the app config.
  if (body.type === "url_verification") {
    return NextResponse.json({ challenge: body.challenge });
  }

  if (body.type === "event_callback") {
    const event = body.event;

    if (event?.type === "message" && event.channel_type !== "im" && event.text && !event.subtype?.includes("changed")) {
      await handlePotentialDealSignal(event);
    }

    if (event?.type === "message" && event.channel_type === "im" && !event.bot_id && event.text) {
      // Correlate by DM channel — the most recently nudged task in that channel.
      // Plain Slack DMs usually aren't threaded, so channel + recency is the
      // simplest reliable match; a reply that's actually about an older nudge
      // in the same channel would misattribute, which is an acceptable
      // tradeoff over building full thread tracking for a first version.
      const task = await prisma.task.findFirst({
        where: { slackChannelId: event.channel, nudgeSentAt: { not: null } },
        orderBy: { nudgeSentAt: "desc" },
      });
      if (task) {
        const replyingUser = await prisma.user.findFirst({ where: { slackUserId: event.user } });
        await prisma.activityEntry.create({
          data: {
            accountId: task.accountId,
            type: "SLACK",
            content: event.text,
            createdById: replyingUser?.id ?? task.ownerId,
          },
        });
      }
    }
  }

  return NextResponse.json({ ok: true });
}

async function handlePotentialDealSignal(event: { channel: string; ts: string; text: string }) {
  const dealsChannelId = process.env.SLACK_DEALS_CHANNEL_ID;
  if (dealsChannelId && event.channel !== dealsChannelId) return;

  const parsed = parseZapierSlackMessage(event.text);
  if (!parsed) return;

  // Dedupe on the unique (channel, ts) constraint rather than checking first —
  // Slack can redeliver the same event, and this way a race between two
  // deliveries can't create two rows for one message.
  let matchedAccountId: string | null = null;
  if (parsed.type === "PLACEMENT") {
    const accounts = await prisma.account.findMany({ select: { id: true, name: true } });
    matchedAccountId = findBestAccountMatch(parsed.data.clientName, accounts)?.id ?? null;
  }

  try {
    await prisma.pendingSignal.create({
      data: {
        type: parsed.type,
        rawText: event.text,
        parsedData: parsed.data,
        matchedAccountId,
        slackChannelId: event.channel,
        slackMessageTs: event.ts,
      },
    });
  } catch (error) {
    // Unique constraint violation = we've already staged this exact message; not an error.
    const isDuplicate = typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "P2002";
    if (!isDuplicate) throw error;
  }
}
