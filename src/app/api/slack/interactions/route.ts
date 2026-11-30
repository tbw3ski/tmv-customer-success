import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifySlackSignature, updateSlackMessageViaResponseUrl, openSlackModal } from "@/lib/slack";
import { completeTask, snoozeTask, recordOtherResponse } from "@/lib/task-core";

const CORE_LOOP_SNOOZE_DAYS = 3;

// Slack's "Interactivity Request URL" — handles both block_actions (button
// clicks, on a nudge DM or a core-loop person-channel nudge) and
// view_submission (the "Other" modal's free text). Returns 401 whenever the
// request can't be verified, which includes SLACK_SIGNING_SECRET simply not
// being set yet (this route is inert until Slack is connected).
export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-slack-signature");
  const timestamp = request.headers.get("x-slack-request-timestamp");

  if (!verifySlackSignature(rawBody, timestamp, signature)) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const payloadRaw = new URLSearchParams(rawBody).get("payload");
  if (!payloadRaw) return new NextResponse("Bad Request", { status: 400 });

  const payload = JSON.parse(payloadRaw);

  if (payload.type === "view_submission") {
    return handleViewSubmission(payload);
  }

  const action = payload.actions?.[0];
  if (!action?.value) return NextResponse.json({ ok: true });

  const taskId = action.value as string;
  const task = await prisma.task.findUnique({ where: { id: taskId } });
  if (!task) return NextResponse.json({ ok: true });

  // Whoever clicked — resolve their internal user record for activity-log
  // attribution, falling back to the task's owner (the pre-core-loop nudges'
  // only recipient, so this keeps that path working unchanged).
  const slackUserId = payload.user?.id as string | undefined;
  const actingUser = slackUserId ? await prisma.user.findFirst({ where: { slackUserId } }) : null;
  const actingUserId = actingUser?.id ?? task.ownerId;
  const responseUrl = payload.response_url as string | undefined;

  switch (action.action_id) {
    case "task_mark_done":
      await completeTask(taskId, actingUserId);
      if (responseUrl) await updateSlackMessageViaResponseUrl(responseUrl, `✅ Marked done: ${task.title}`);
      break;
    case "task_snooze":
      await snoozeTask(taskId, actingUserId);
      if (responseUrl) await updateSlackMessageViaResponseUrl(responseUrl, `🕐 Snoozed 1 week: ${task.title}`);
      break;
    case "core_task_done":
      await completeTask(taskId, actingUserId);
      if (responseUrl) await updateSlackMessageViaResponseUrl(responseUrl, `✅ Done — ${task.title}`);
      break;
    case "core_task_snooze":
      await snoozeTask(taskId, actingUserId, CORE_LOOP_SNOOZE_DAYS);
      if (responseUrl)
        await updateSlackMessageViaResponseUrl(responseUrl, `🕐 Snoozed ${CORE_LOOP_SNOOZE_DAYS}d — ${task.title}`);
      break;
    case "core_task_other": {
      // "Other" needs free text, so instead of resolving the nudge immediately,
      // open a modal. The nudge message is left as-is until the modal is
      // submitted (handleViewSubmission below), carrying the response_url
      // forward via private_metadata so that submission can still update it.
      if (payload.trigger_id) {
        await openSlackModal(payload.trigger_id, {
          type: "modal",
          callback_id: "core_task_other_submit",
          private_metadata: JSON.stringify({ taskId, responseUrl: responseUrl ?? null }),
          title: { type: "plain_text", text: "Update" },
          submit: { type: "plain_text", text: "Submit" },
          close: { type: "plain_text", text: "Cancel" },
          blocks: [
            {
              type: "input",
              block_id: "note_block",
              label: { type: "plain_text", text: `What's the update on "${task.title}"?` },
              element: { type: "plain_text_input", action_id: "note_input", multiline: true },
            },
          ],
        });
      }
      break;
    }
  }

  return NextResponse.json({ ok: true });
}

async function handleViewSubmission(payload: {
  view: { callback_id: string; private_metadata: string; state: { values: Record<string, Record<string, { value?: string }>> } };
  user?: { id?: string };
}) {
  if (payload.view?.callback_id !== "core_task_other_submit") return NextResponse.json({ ok: true });

  const { taskId, responseUrl } = JSON.parse(payload.view.private_metadata) as {
    taskId: string;
    responseUrl: string | null;
  };
  const note = payload.view.state.values.note_block?.note_input?.value?.trim();
  if (!note) return NextResponse.json({ ok: true });

  const slackUserId = payload.user?.id;
  const task = await prisma.task.findUnique({ where: { id: taskId } });
  if (!task) return NextResponse.json({ ok: true });

  const actingUser = slackUserId ? await prisma.user.findFirst({ where: { slackUserId } }) : null;
  const actingUserId = actingUser?.id ?? task.ownerId;

  await recordOtherResponse(taskId, actingUserId, note);
  if (responseUrl) await updateSlackMessageViaResponseUrl(responseUrl, `✏️ ${note}`);

  return NextResponse.json({ response_action: "clear" });
}
