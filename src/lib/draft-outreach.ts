import "server-only";
import Anthropic from "@anthropic-ai/sdk";

export type DraftContext = {
  accountName: string;
  segmentLabel: string;
  lifecycleLabel: string;
  ownerName: string;
  taskTitle: string;
  taskDescription: string | null;
  championName: string | null;
  championTitle: string | null;
  missingIndicatorLabels: string[];
};

function placeholderDraft(context: DraftContext): string {
  const contact = context.championName ? `${context.championName}${context.championTitle ? ` (${context.championTitle})` : ""}` : "the client contact";
  return (
    `[Draft unavailable — set ANTHROPIC_API_KEY to enable AI-drafted outreach]\n\n` +
    `Play: ${context.taskTitle}\n` +
    `Reach out to ${contact} at ${context.accountName} regarding: ${context.taskDescription ?? context.taskTitle}.`
  );
}

/**
 * Drafts a short outreach message for ${context.ownerName} to review and send —
 * this app never sends anything on its own (see the plan's trust-boundary
 * decision: internal Slack nudges can auto-send, client-facing content
 * always waits for a human). Falls back to a labeled placeholder if
 * ANTHROPIC_API_KEY isn't set or the API call fails, so task generation
 * never blocks on drafting.
 */
export async function draftOutreachMessage(context: DraftContext): Promise<string> {
  if (!process.env.ANTHROPIC_API_KEY) {
    return placeholderDraft(context);
  }

  try {
    const client = new Anthropic();
    const response = await client.messages.create({
      model: "claude-opus-5",
      max_tokens: 500,
      output_config: { effort: "low" },
      system:
        "You draft short, specific outreach messages for The Mil Vet, a boutique executive search firm, to send to its own account owners " +
        "(never directly to the client). The account owner will review and personalize before sending anything client-facing. Be concrete " +
        "and brief — 3-5 sentences. Reference the real context given. No filler, no generic relationship-building language. Output only the " +
        "message text, no preamble, no subject line unless it's a client-facing email draft.",
      messages: [{ role: "user", content: buildPrompt(context) }],
    });

    const textBlock = response.content.find((block) => block.type === "text");
    return textBlock && "text" in textBlock ? textBlock.text.trim() : placeholderDraft(context);
  } catch (error) {
    console.error("draftOutreachMessage failed, using placeholder:", error);
    return placeholderDraft(context);
  }
}

function buildPrompt(context: DraftContext): string {
  const lines = [
    `Account: ${context.accountName} (${context.segmentLabel} segment, ${context.lifecycleLabel} lifecycle stage)`,
    `Task owner: ${context.ownerName}`,
    `Playbook step: ${context.taskTitle}`,
  ];
  if (context.taskDescription) lines.push(`Step detail: ${context.taskDescription}`);
  if (context.championName) lines.push(`Champion contact: ${context.championName}${context.championTitle ? `, ${context.championTitle}` : ""}`);
  if (context.missingIndicatorLabels.length > 0) lines.push(`Missing signal (no data): ${context.missingIndicatorLabels.join(", ")}`);
  lines.push("", `Draft the message ${context.ownerName} should send for this step.`);
  return lines.join("\n");
}
