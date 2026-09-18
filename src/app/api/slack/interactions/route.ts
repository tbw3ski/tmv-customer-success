import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifySlackSignature, updateSlackMessageViaResponseUrl } from "@/lib/slack";
import { completeTask, snoozeTask } from "@/lib/task-core";

// Slack's "Interactivity Request URL" — button clicks on a nudge DM. Returns
// 401 whenever the request can't be verified, which includes SLACK_SIGNING_SECRET
// simply not being set yet (this route is inert until Phase B is connected).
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
  const action = payload.actions?.[0];
  if (!action?.value) return NextResponse.json({ ok: true });

  const taskId = action.value as string;
  const task = await prisma.task.findUnique({ where: { id: taskId } });
  if (!task) return NextResponse.json({ ok: true });

  // The owner who clicked is who the DM went to — resolve their internal user
  // record for activity-log attribution, falling back to the task's own owner.
  const slackUserId = payload.user?.id as string | undefined;
  const actingUser = slackUserId ? await prisma.user.findFirst({ where: { slackUserId } }) : null;
  const actingUserId = actingUser?.id ?? task.ownerId;
  const responseUrl = payload.response_url as string | undefined;

  if (action.action_id === "task_mark_done") {
    await completeTask(taskId, actingUserId);
    if (responseUrl) await updateSlackMessageViaResponseUrl(responseUrl, `✅ Marked done: ${task.title}`);
  } else if (action.action_id === "task_snooze") {
    await snoozeTask(taskId, actingUserId);
    if (responseUrl) await updateSlackMessageViaResponseUrl(responseUrl, `🕐 Snoozed 1 week: ${task.title}`);
  }

  return NextResponse.json({ ok: true });
}
