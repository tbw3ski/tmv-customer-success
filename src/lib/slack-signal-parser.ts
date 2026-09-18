/**
 * Parses the team's own Zapier-posted "New Deal Closed!" and "Ring the gong!"
 * Slack messages into structured fields. Pure and DB-free by design — this
 * only extracts what the message says; matching it to real Users/Sponsors/
 * Accounts happens in pending-signals-data.ts, and nothing here writes
 * anything. The two message templates aren't perfectly consistent (field
 * names vary between deal postings, and the candidate/start-date line isn't
 * bold-labeled like the rest), so this is a best-effort parse — the raw text
 * is always kept alongside it for a human to sanity-check.
 */

export type ParsedNewClient = {
  companyName: string | null;
  clientType: string | null;
  sponsorName: string | null;
  companyHQ: string | null;
  role: string | null;
  successFee: string | null;
  retainerAmount: string | null;
  accountManagerName: string | null;
  salesRepName: string | null;
  specialTerms: string | null;
};

export type ParsedPlacement = {
  clientName: string | null;
  location: string | null;
  baseCompensation: string | null;
  bonusCompensation: string | null;
  totalCompensation: string | null;
  candidateName: string | null;
  startDate: string | null;
};

export type ParsedSignal = { type: "NEW_CLIENT"; data: ParsedNewClient } | { type: "PLACEMENT"; data: ParsedPlacement };

/** Slack mrkdwn `*Label:* value` lines, plus bullet lines (under a label with no inline value) folded into that label. */
function extractLabelValuePairs(text: string): Record<string, string> {
  const pairs: Record<string, string> = {};
  let openLabel: string | null = null;

  for (const line of text.split("\n")) {
    const labelMatch = line.match(/^\*([^*]+):\*\s*(.*)$/);
    if (labelMatch) {
      const label = labelMatch[1].trim();
      const value = labelMatch[2].trim();
      pairs[label] = value;
      openLabel = value ? null : label;
      continue;
    }
    const bulletMatch = line.match(/^[•\-]\s*(.+)$/);
    if (bulletMatch && openLabel) {
      pairs[openLabel] = pairs[openLabel] ? `${pairs[openLabel]}\n${bulletMatch[1].trim()}` : bulletMatch[1].trim();
    }
  }
  return pairs;
}

function pick(pairs: Record<string, string>, ...candidateLabels: string[]): string | null {
  for (const candidate of candidateLabels) {
    const key = Object.keys(pairs).find((k) => k.toLowerCase() === candidate.toLowerCase());
    if (key && pairs[key]) return pairs[key];
  }
  return null;
}

export function parseZapierSlackMessage(text: string): ParsedSignal | null {
  const normalized = text.trim();
  const isNewClient = /new deal closed/i.test(normalized);
  const isPlacement = /ring the gong/i.test(normalized) || /invoice\s*&\s*commission/i.test(normalized);
  if (!isNewClient && !isPlacement) return null;

  const pairs = extractLabelValuePairs(normalized);

  if (isNewClient) {
    return {
      type: "NEW_CLIENT",
      data: {
        companyName: pick(pairs, "Company", "Client"),
        clientType: pick(pairs, "Client Type", "Client Status"),
        sponsorName: pick(pairs, "PE/VC Sponsor", "Sponsor"),
        companyHQ: pick(pairs, "Company HQ"),
        role: pick(pairs, "Role", "Deal Type"),
        successFee: pick(pairs, "Success Fee"),
        retainerAmount: pick(pairs, "Retainer Amount"),
        accountManagerName: pick(pairs, "Account Manager"),
        salesRepName: pick(pairs, "Sales Rep"),
        specialTerms: pick(pairs, "Special Terms"),
      },
    };
  }

  // The candidate/start-date line isn't bold-labeled like the rest — it arrives as
  // one plain line: "Candidate: Ken Ebner | Start Date: 2026-09-21".
  const candidateLine = normalized.match(/Candidate:\s*([^|]+?)\s*\|\s*Start Date:\s*(\S+)/i);

  return {
    type: "PLACEMENT",
    data: {
      clientName: pick(pairs, "Client"),
      location: pick(pairs, "Location (Taxes)", "Location"),
      baseCompensation: pick(pairs, "Base Compensation"),
      bonusCompensation: pick(pairs, "Bonus Compensation"),
      totalCompensation: pick(pairs, "Total Compensation"),
      candidateName: candidateLine?.[1]?.trim() ?? null,
      startDate: candidateLine?.[2]?.trim() ?? null,
    },
  };
}
