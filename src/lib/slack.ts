import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

const SLACK_API = "https://slack.com/api";
const MAX_REQUEST_AGE_SECONDS = 60 * 5;

export type SlackSendResult = { channel: string; ts: string } | null;

/**
 * Posts a DM to a Slack user with "Mark done" / "Snooze 1 week" buttons, the
 * task id carried directly in each button's value (simplest possible
 * correlation). Returns null — logging why, never throwing — when
 * SLACK_BOT_TOKEN isn't set or the user has no resolved slackUserId, so
 * callers (playbook-automation.ts) can always await this without a try/catch.
 */
export async function sendSlackDM(slackUserId: string | null, taskId: string, title: string, draftContent: string | null): Promise<SlackSendResult> {
  const token = process.env.SLACK_BOT_TOKEN;
  if (!token) {
    console.log(`[slack] SLACK_BOT_TOKEN not set — skipping nudge for task ${taskId}`);
    return null;
  }
  if (!slackUserId) {
    console.log(`[slack] no slackUserId on record for this task's owner — skipping nudge for task ${taskId}`);
    return null;
  }

  const blocks = buildNudgeBlocks(taskId, title, draftContent);

  try {
    const openRes = await fetch(`${SLACK_API}/conversations.open`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ users: slackUserId }),
    });
    const openData = await openRes.json();
    if (!openData.ok || !openData.channel?.id) {
      console.error("[slack] conversations.open failed:", openData.error ?? openData);
      return null;
    }
    const channel = openData.channel.id as string;

    const postRes = await fetch(`${SLACK_API}/chat.postMessage`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ channel, text: title, blocks }),
    });
    const postData = await postRes.json();
    if (!postData.ok || !postData.ts) {
      console.error("[slack] chat.postMessage failed:", postData.error ?? postData);
      return null;
    }

    return { channel, ts: postData.ts as string };
  } catch (error) {
    console.error("[slack] sendSlackDM failed:", error);
    return null;
  }
}

function buildNudgeBlocks(taskId: string, title: string, draftContent: string | null) {
  const blocks: object[] = [
    { type: "section", text: { type: "mrkdwn", text: `*${title}*` } },
  ];
  if (draftContent) {
    blocks.push({ type: "section", text: { type: "mrkdwn", text: `\`\`\`${draftContent.slice(0, 2800)}\`\`\`` } });
  }
  blocks.push({
    type: "actions",
    elements: [
      { type: "button", text: { type: "plain_text", text: "✅ Mark done" }, style: "primary", action_id: "task_mark_done", value: taskId },
      { type: "button", text: { type: "plain_text", text: "🕐 Snooze 1 week" }, action_id: "task_snooze", value: taskId },
    ],
  });
  return blocks;
}

/**
 * Verifies a webhook request actually came from Slack — HMAC-SHA256 over
 * `v0:{timestamp}:{rawBody}` using SLACK_SIGNING_SECRET, per Slack's signing
 * spec. Returns false (never throws) if the secret isn't configured, the
 * timestamp is stale (replay protection), or the signature doesn't match —
 * callers should reject the request on any false.
 */
export function verifySlackSignature(rawBody: string, timestamp: string | null, signature: string | null): boolean {
  const secret = process.env.SLACK_SIGNING_SECRET;
  if (!secret || !timestamp || !signature) return false;

  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > MAX_REQUEST_AGE_SECONDS) return false;

  const expected = "v0=" + createHmac("sha256", secret).update(`v0:${timestamp}:${rawBody}`).digest("hex");
  const expectedBuf = Buffer.from(expected);
  const actualBuf = Buffer.from(signature);
  if (expectedBuf.length !== actualBuf.length) return false;
  return timingSafeEqual(expectedBuf, actualBuf);
}

/**
 * Posts a core-loop nudge into a person's standing channel (app bot + Bray +
 * that person) — not a DM. Same button pattern as sendSlackDM, plus a third
 * "Other" button that opens a free-text modal (handled in
 * src/app/api/slack/interactions/route.ts via trigger_id, not here, since
 * opening a modal needs the interaction payload's trigger_id, not just a
 * channel to post into). Returns null — logging why, never throwing — when
 * SLACK_BOT_TOKEN isn't set or the person has no personChannelId on record.
 */
export async function sendCoreLoopNudge(
  channelId: string | null,
  taskId: string,
  accountName: string,
  title: string,
  dueLabel: string
): Promise<SlackSendResult> {
  const token = process.env.SLACK_BOT_TOKEN;
  if (!token) {
    console.log(`[slack] SLACK_BOT_TOKEN not set — skipping core-loop nudge for task ${taskId}`);
    return null;
  }
  if (!channelId) {
    console.log(`[slack] no personChannelId on record — skipping core-loop nudge for task ${taskId}`);
    return null;
  }

  const blocks = buildCoreLoopNudgeBlocks(taskId, accountName, title, dueLabel);

  try {
    const postRes = await fetch(`${SLACK_API}/chat.postMessage`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ channel: channelId, text: `${dueLabel} — ${accountName}: ${title}`, blocks }),
    });
    const postData = await postRes.json();
    if (!postData.ok || !postData.ts) {
      console.error("[slack] chat.postMessage (core loop) failed:", postData.error ?? postData);
      return null;
    }
    return { channel: channelId, ts: postData.ts as string };
  } catch (error) {
    console.error("[slack] sendCoreLoopNudge failed:", error);
    return null;
  }
}

function buildCoreLoopNudgeBlocks(taskId: string, accountName: string, title: string, dueLabel: string) {
  return [
    { type: "section", text: { type: "mrkdwn", text: `*${dueLabel} — ${accountName}*\n${title}` } },
    {
      type: "actions",
      elements: [
        { type: "button", text: { type: "plain_text", text: "✅ Done" }, style: "primary", action_id: "core_task_done", value: taskId },
        { type: "button", text: { type: "plain_text", text: "🕐 Snooze 3 days" }, action_id: "core_task_snooze", value: taskId },
        { type: "button", text: { type: "plain_text", text: "✏️ Other" }, action_id: "core_task_other", value: taskId },
      ],
    },
  ];
}

/** Posts a read-only block (no buttons) into a person's channel — used by the Monday weekly look-ahead. */
export async function sendChannelMessage(channelId: string | null, text: string, blocks: object[]): Promise<void> {
  const token = process.env.SLACK_BOT_TOKEN;
  if (!token || !channelId) {
    console.log(`[slack] SLACK_BOT_TOKEN or channelId missing — skipping channel message`);
    return;
  }
  try {
    const res = await fetch(`${SLACK_API}/chat.postMessage`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ channel: channelId, text, blocks }),
    });
    const data = await res.json();
    if (!data.ok) console.error("[slack] sendChannelMessage failed:", data.error ?? data);
  } catch (error) {
    console.error("[slack] sendChannelMessage failed:", error);
  }
}

/**
 * Opens a Slack modal (views.open) — used for the "Other" button's free-text
 * entry and for confirming an unprompted typed client update. Needs the
 * interaction payload's trigger_id, which expires in 3 seconds, so callers
 * must invoke this immediately after receiving the payload.
 */
export async function openSlackModal(triggerId: string, view: object): Promise<void> {
  const token = process.env.SLACK_BOT_TOKEN;
  if (!token) {
    console.log("[slack] SLACK_BOT_TOKEN not set — skipping modal open");
    return;
  }
  try {
    const res = await fetch(`${SLACK_API}/views.open`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ trigger_id: triggerId, view }),
    });
    const data = await res.json();
    if (!data.ok) console.error("[slack] views.open failed:", data.error ?? data);
  } catch (error) {
    console.error("[slack] openSlackModal failed:", error);
  }
}

/**
 * Replaces a nudge's buttons with a confirmation via Slack's response_url —
 * called from the interactions webhook after handling a click, so the
 * interaction feels finished inside Slack rather than leaving stale buttons.
 */
export async function updateSlackMessageViaResponseUrl(responseUrl: string, text: string): Promise<void> {
  try {
    await fetch(responseUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ replace_original: true, text }),
    });
  } catch (error) {
    console.error("[slack] updateSlackMessageViaResponseUrl failed:", error);
  }
}
