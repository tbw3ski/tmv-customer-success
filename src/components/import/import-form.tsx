"use client";

import { useActionState } from "react";
import { previewImportAction, commitImportAction, type ImportPreviewState } from "@/lib/actions/import-actions";
import { IMPORT_COLUMNS } from "@/lib/import-columns";
import { Badge } from "@/components/ui/badge";

export function ImportForm() {
  const [preview, previewFormAction, previewPending] = useActionState<ImportPreviewState, FormData>(previewImportAction, undefined);
  const [committed, commitFormAction, commitPending] = useActionState<ImportPreviewState, FormData>(commitImportAction, undefined);

  const state = committed ?? preview;
  const hasErrors = state?.results.some((r) => r.errors.length > 0);

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        Expected columns: {IMPORT_COLUMNS.join(", ")}. Segment must match an existing segment key (e.g. STRATEGIC/HIGH_POTENTIAL/RUN_RATE) and Owner Email must match an existing user.
      </div>

      <form action={previewFormAction} className="space-y-2">
        <input type="file" name="file" accept=".csv,text/csv" className="block text-sm" />
        <p className="text-xs text-slate-500">— or paste CSV below —</p>
        <textarea name="csvText" rows={6} placeholder="Account Name,Segment,Owner Email,Sponsor,TTM Revenue,Searches Completed,Last Placement Date,Notes" className="w-full rounded-md border border-slate-300 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-800" />
        <button type="submit" disabled={previewPending} className="rounded-md bg-brand-navy px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-navy-light disabled:opacity-50 dark:bg-brand-gold dark:text-brand-navy">
          {previewPending ? "Validating…" : "Preview"}
        </button>
      </form>

      {state && state.results.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">{state.results.length} rows{state.committed ? " imported." : " previewed."}</p>
          <div className="max-h-96 overflow-auto rounded-md border border-slate-200 dark:border-slate-800">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-left dark:bg-slate-900">
                <tr>
                  <th className="px-2 py-1">Account</th>
                  <th className="px-2 py-1">Status</th>
                </tr>
              </thead>
              <tbody>
                {state.results.map((r, i) => (
                  <tr key={i} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="px-2 py-1">{r.row["Account Name"] || "(blank)"}</td>
                    <td className="px-2 py-1">
                      {r.errors.length === 0 ? (
                        <Badge colorClasses="bg-emerald-100 text-emerald-800 border-emerald-200">Valid</Badge>
                      ) : (
                        <span className="text-red-600">{r.errors.join(" ")}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {!state.committed && (
            <form action={commitFormAction}>
              <input type="hidden" name="csvText" value={state.csvText} />
              <button
                type="submit"
                disabled={hasErrors || commitPending}
                className="rounded-md bg-brand-navy px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-navy-light disabled:opacity-50 dark:bg-brand-gold dark:text-brand-navy"
              >
                {commitPending ? "Importing…" : hasErrors ? "Fix errors before importing" : `Import ${state.results.length} accounts`}
              </button>
            </form>
          )}
          {state.committed && <p className="text-sm text-emerald-600">Import complete.</p>}
        </div>
      )}
    </div>
  );
}
