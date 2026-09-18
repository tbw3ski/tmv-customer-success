"use client";

import { useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { nudgeOwnerAction } from "@/lib/actions/account-actions";

/**
 * The Phase B action surface for one task: Slack status chip, a "View draft"
 * toggle when a draft exists, and the "Nudge (again)" button. Shared by the
 * dashboard Priority Queue and the account detail page's task list.
 */
export function DraftAndNudge({
  taskId,
  accountId,
  draftContent,
  nudgeSentAt,
}: {
  taskId: string;
  accountId: string;
  draftContent: string | null;
  nudgeSentAt: Date | null;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {nudgeSentAt ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-brand-gold/40 bg-brand-gold/10 px-1.5 py-0.5 text-[10px] font-medium text-brand-navy dark:text-brand-gold-light">
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            Nudged {formatDistanceToNow(nudgeSentAt, { addSuffix: true })}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-400 dark:border-slate-700 dark:bg-slate-800">
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            Not yet nudged
          </span>
        )}
        {draftContent && (
          <button type="button" onClick={() => setOpen((v) => !v)} className="text-[11px] font-medium text-brand-navy underline hover:text-brand-gold dark:text-brand-gold-light">
            {open ? "Hide draft" : "View draft"}
          </button>
        )}
        <form action={nudgeOwnerAction}>
          <input type="hidden" name="taskId" value={taskId} />
          <input type="hidden" name="accountId" value={accountId} />
          <button type="submit" className="text-[11px] font-medium text-slate-500 underline hover:text-brand-navy dark:text-slate-400 dark:hover:text-brand-gold-light">
            {nudgeSentAt ? "Nudge again" : "Nudge"}
          </button>
        </form>
      </div>
      {open && draftContent && (
        <div className="mt-2 max-w-md rounded-md border border-slate-200 bg-slate-50 p-2.5 text-[11px] leading-relaxed whitespace-pre-line text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
          {draftContent}
        </div>
      )}
    </div>
  );
}
