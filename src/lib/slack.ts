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
