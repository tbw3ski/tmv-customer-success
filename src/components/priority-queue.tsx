"use client";

import { useState } from "react";
import Link from "next/link";
import { tierColorClasses, TIER_COLOR_VAR, LIFECYCLE_COLOR_VAR } from "@/lib/tier-style";
import { LIFECYCLE_STAGE_LABEL } from "@/lib/lifecycle";
import { DraftAndNudge } from "@/components/draft-and-nudge";
import type { PriorityQueueRow } from "@/lib/dashboard-data";

type ExpansionRow = {
  id: string;
  accountId: string;
  description: string;
  expectedRole: string | null;
  expectedTiming: string | null;
  likelihood: "LOW" | "MEDIUM" | "HIGH";
  account: { name: string; segment: { label: string } };
};

function currency(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

const LIKELIHOOD_BADGE: Record<string, string> = {
  HIGH: tierColorClasses("emerald"),
  MEDIUM: tierColorClasses("amber"),
  LOW: tierColorClasses("slate"),
};

function NextPlayCell({ row }: { row: PriorityQueueRow }) {
  if (!row.nextPlay) {
    return <span className="text-slate-300 dark:text-slate-600">No open task</span>;
  }

  return (
    <div>
      <div className="mb-1.5">{row.nextPlay}</div>
      {row.nextPlayTaskId && (
        <DraftAndNudge taskId={row.nextPlayTaskId} accountId={row.accountId} draftContent={row.draftContent} nudgeSentAt={row.nudgeSentAt} />
      )}
    </div>
  );
}

export function PriorityQueue({ atRisk, expansion }: { atRisk: PriorityQueueRow[]; expansion: ExpansionRow[] }) {
  const [tab, setTab] = useState<"risk" | "expansion">("risk");

  return (
    <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3 dark:border-slate-800">
        <h2 className="text-xs font-semibold tracking-wide text-slate-900 uppercase dark:text-slate-100">Priority Queue</h2>
        <div className="flex gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-800/60">
          <button
            type="button"
            onClick={() => setTab("risk")}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === "risk" ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"
            }`}
          >
            At Risk <span className="ml-1 font-mono text-[11px] text-slate-400">{atRisk.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("expansion")}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === "expansion" ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"
            }`}
          >
            Expansion Ready <span className="ml-1 font-mono text-[11px] text-slate-400">{expansion.length}</span>
          </button>
        </div>
      </div>

      <p className="px-5 pt-3 pb-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        {tab === "risk"
          ? "Needs Work and Bad accounts, ranked by dollars exposed rather than score — a Yellow $300K account outranks a Red $60K one. Each row is the play the owner runs next."
          : "Forecasted growth logged against the Expansion Opportunity pipeline, ranked by likelihood."}
      </p>

      <div className="overflow-x-auto">
        {tab === "risk" ? (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="text-left text-[10.5px] font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
                <th className="px-5 py-2.5">Client</th>
                <th className="px-3 py-2.5">Segment</th>
                <th className="px-3 py-2.5">Owner</th>
                <th className="px-3 py-2.5">Tier</th>
                <th className="px-3 py-2.5">Score</th>
                <th className="px-3 py-2.5">Trend</th>
                <th className="px-3 py-2.5">At Risk</th>
                <th className="px-3 py-2.5">Next Play</th>
              </tr>
            </thead>
            <tbody>
              {atRisk.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-6 text-center text-slate-400">
                    Nothing Needs Work or Bad right now.
                  </td>
                </tr>
              )}
              {atRisk.map((row) => (
                <tr
                  key={row.accountId}
                  className="border-t border-slate-100 dark:border-slate-800"
                  style={{ boxShadow: `inset 3px 0 0 ${TIER_COLOR_VAR[row.tierColor] ?? "transparent"}` }}
                >
                  <td className="px-5 py-3">
                    <Link href={`/accounts/${row.accountId}`} className="font-medium text-slate-900 hover:text-brand-navy hover:underline dark:text-slate-100 dark:hover:text-brand-gold">
                      {row.accountName}
                    </Link>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {row.championDeparted && (
                        <span className="rounded-full border border-red-200 bg-red-50 px-1.5 py-0.5 text-[9.5px] font-semibold tracking-wide text-red-700 uppercase dark:border-red-900 dark:bg-red-950 dark:text-red-300">
                          Champion Left
                        </span>
                      )}
                      <span
                        className="rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold tracking-wide text-white uppercase"
                        style={{ background: LIFECYCLE_COLOR_VAR[row.lifecycleStage] }}
                      >
                        {LIFECYCLE_STAGE_LABEL[row.lifecycleStage]}
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-slate-500 dark:text-slate-400">{row.segmentLabel}</td>
                  <td className="px-3 py-3 text-slate-500 dark:text-slate-400">{row.ownerName}</td>
                  <td className="px-3 py-3">
                    <span className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-bold ${tierColorClasses(row.tierColor)}`}>
                      {row.tierLabel.toUpperCase()}
                    </span>
                  </td>
                  <td className="px-3 py-3 font-mono">
                    <div className="font-semibold">{row.score ?? "—"}</div>
                    {row.score != null && (
                      <div className="mt-1.5 h-1 w-14 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${row.score}%`, background: TIER_COLOR_VAR[row.tierColor] ?? "var(--tier-unscored)" }}
                        />
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-3 font-mono">
                    {row.trend == null ? (
                      <span className="text-slate-300 dark:text-slate-600">—</span>
                    ) : (
                      <span className={row.trend >= 0 ? "text-emerald-600" : "text-red-600"}>
                        {row.trend > 0 ? "+" : ""}
                        {row.trend}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3 font-mono font-semibold">{currency(Math.round(row.revenueAtRisk))}</td>
                  <td className="px-3 py-3 text-slate-600 dark:text-slate-300">
                    <NextPlayCell row={row} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="text-left text-[10.5px] font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
                <th className="px-5 py-2.5">Client</th>
                <th className="px-3 py-2.5">Segment</th>
                <th className="px-3 py-2.5">Likelihood</th>
                <th className="px-3 py-2.5">Expected Role</th>
                <th className="px-3 py-2.5">Timing</th>
                <th className="px-3 py-2.5">Opportunity</th>
              </tr>
            </thead>
            <tbody>
              {expansion.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-6 text-center text-slate-400">
                    No open expansion opportunities.
                  </td>
                </tr>
              )}
              {expansion.map((row) => (
                <tr key={row.id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-5 py-3">
                    <Link href={`/accounts/${row.accountId}`} className="font-medium text-slate-900 hover:text-brand-navy hover:underline dark:text-slate-100 dark:hover:text-brand-gold">
                      {row.account.name}
                    </Link>
                  </td>
                  <td className="px-3 py-3 text-slate-500 dark:text-slate-400">{row.account.segment.label}</td>
                  <td className="px-3 py-3">
                    <span className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-bold ${LIKELIHOOD_BADGE[row.likelihood]}`}>
                      {row.likelihood}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-slate-500 dark:text-slate-400">{row.expectedRole ?? "—"}</td>
                  <td className="px-3 py-3 text-slate-500 dark:text-slate-400">{row.expectedTiming ?? "—"}</td>
                  <td className="px-3 py-3 text-slate-600 dark:text-slate-300">{row.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
