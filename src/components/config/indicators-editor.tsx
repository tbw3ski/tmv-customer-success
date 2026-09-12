"use client";

import { useActionState } from "react";
import { updateIndicatorWeightsAction, createIndicatorAction, type SaveState } from "@/lib/actions/config-actions";
import type { IndicatorDef, SegmentDef, IndicatorWeight } from "@prisma/client";

const CRITERIA_HINT =
  "Good leading indicators are: binary, measurable, ubiquitous (every account has it), matter a lot, leading (not lagging), time-bounded, and actionable.";

export function IndicatorsEditor({
  indicators,
  segments,
  weights,
}: {
  indicators: IndicatorDef[];
  segments: SegmentDef[];
  weights: IndicatorWeight[];
}) {
  const [state, action, pending] = useActionState<SaveState, FormData>(updateIndicatorWeightsAction, undefined);
  const weightOf = (indicatorId: string, segmentKey: string) =>
    weights.find((w) => w.indicatorId === indicatorId && w.segmentKey === segmentKey)?.weight ?? 0;

  return (
    <form action={action} className="space-y-4">
      <p className="text-xs text-slate-500 dark:text-slate-400">{CRITERIA_HINT}</p>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Weights are per segment — the same indicator can matter a lot for one segment and barely at all for another. Each segment&apos;s
        active-indicator weights must sum to 100%.
      </p>
      {indicators.map((indicator) => (
        <div key={indicator.id} className="rounded-md border border-slate-200 p-3 dark:border-slate-800">
          <input type="hidden" name="indicatorId" value={indicator.id} />
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-sm font-medium">
              <input type="checkbox" name={`active_${indicator.id}`} defaultChecked={indicator.active} />
              Active
            </label>
            <input
              name={`label_${indicator.id}`}
              defaultValue={indicator.label}
              className="min-w-[14rem] flex-1 rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
            {indicator.automatable && (
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">
                Automatable{indicator.refreshCadence ? ` · ${indicator.refreshCadence}` : ""}
              </span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-3">
            {segments.map((segment) => (
              <label key={segment.key} className="flex items-center gap-1 text-sm text-slate-500">
                {segment.label}
                <input
                  type="number"
                  min={0}
                  max={100}
                  name={`weight_${indicator.id}_${segment.key}`}
                  defaultValue={Math.round(weightOf(indicator.id, segment.key) * 100)}
                  className="w-16 rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
                %
              </label>
            ))}
          </div>
          <textarea
            name={`description_${indicator.id}`}
            defaultValue={indicator.description ?? ""}
            placeholder="Description"
            rows={1}
            className="mt-2 w-full rounded-md border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
          />
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            <DefinitionField name={`red_${indicator.id}`} label="Red when…" defaultValue={indicator.redDefinition} />
            <DefinitionField name={`yellow_${indicator.id}`} label="Yellow when…" defaultValue={indicator.yellowDefinition} />
            <DefinitionField name={`green_${indicator.id}`} label="Green when…" defaultValue={indicator.greenDefinition} />
          </div>
        </div>
      ))}

      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state?.success && <p className="text-sm text-emerald-600">Saved.</p>}

      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-brand-navy px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-navy-light disabled:opacity-50 dark:bg-brand-gold dark:text-brand-navy"
      >
        {pending ? "Saving…" : "Save indicators"}
      </button>

      <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Add a new indicator</p>
        <AddIndicatorForm />
      </div>
    </form>
  );
}

function DefinitionField({ name, label, defaultValue }: { name: string; label: string; defaultValue: string }) {
  return (
    <label className="block text-xs text-slate-500">
      {label}
      <input name={name} defaultValue={defaultValue} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800" />
    </label>
  );
}

function AddIndicatorForm() {
  return (
    <div className="flex flex-wrap gap-2">
      <input
        name="label"
        placeholder="New indicator label"
        className="min-w-[14rem] flex-1 rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800"
      />
      <button
        formAction={createIndicatorAction}
        formNoValidate
        className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
      >
        Add (inactive, weight 0%)
      </button>
    </div>
  );
}
