import { Card, CardHeader, CardBody } from "@/components/ui/card";
import { confirmNewClientAction, confirmPlacementAction, dismissSignalAction } from "@/lib/actions/pending-signal-actions";
import { findBestUserMatch } from "@/lib/pending-signals-data";
import type { ParsedNewClient, ParsedPlacement } from "@/lib/slack-signal-parser";

type Signal = {
  id: string;
  type: "NEW_CLIENT" | "PLACEMENT";
  rawText: string;
  parsedData: unknown;
  matchedAccount: { id: string; name: string } | null;
};

type FormOptions = {
  segments: { key: string; label: string }[];
  owners: { id: string; name: string }[];
  sponsors: { id: string; name: string }[];
  accounts: { id: string; name: string }[];
};

function DismissButton({ signalId }: { signalId: string }) {
  return (
    <form action={dismissSignalAction}>
      <input type="hidden" name="signalId" value={signalId} />
      <button type="submit" className="text-xs text-slate-400 underline hover:text-slate-600 dark:hover:text-slate-300">
        Not relevant — dismiss
      </button>
    </form>
  );
}

function NewClientCard({ signal, options }: { signal: Signal; options: FormOptions }) {
  const data = signal.parsedData as ParsedNewClient;
  const matchedOwner = findBestUserMatch(data.accountManagerName ?? data.salesRepName, options.owners);

  return (
    <div className="rounded-lg border border-brand-gold/40 bg-brand-gold/5 p-4 dark:border-brand-gold/30 dark:bg-brand-gold/10">
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="rounded-full bg-brand-navy px-2 py-0.5 text-[10px] font-bold tracking-wide text-white uppercase dark:bg-brand-gold dark:text-brand-navy">
            New client detected
          </span>
          <h3 className="font-display mt-1.5 text-lg text-slate-900 dark:text-white">{data.companyName ?? "Unnamed company"}</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {data.role && <>{data.role} · </>}
            {data.sponsorName && <>Sponsor: {data.sponsorName} · </>}
            {(data.accountManagerName || data.salesRepName) && <>Rep: {data.accountManagerName ?? data.salesRepName}</>}
          </p>
        </div>
        <DismissButton signalId={signal.id} />
      </div>

      <form action={confirmNewClientAction} className="mt-3 flex flex-wrap items-end gap-2 border-t border-brand-gold/30 pt-3">
        <input type="hidden" name="signalId" value={signal.id} />
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-slate-500 dark:text-slate-400">Account name</span>
          <input name="name" defaultValue={data.companyName ?? ""} required className="rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-slate-500 dark:text-slate-400">Segment</span>
          <select name="segmentKey" required defaultValue="" className="rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800">
            <option value="" disabled>
              Choose…
            </option>
            {options.segments.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-slate-500 dark:text-slate-400">Owner</span>
          <select name="ownerId" required defaultValue={matchedOwner?.id ?? ""} className="rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800">
            <option value="" disabled>
              Choose…
            </option>
            {options.owners.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-slate-500 dark:text-slate-400">Sponsor (optional)</span>
          <input name="sponsorName" defaultValue={data.sponsorName ?? ""} placeholder="None" className="w-40 rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-slate-500 dark:text-slate-400">TTM revenue ($)</span>
          <input name="ttmRevenue" type="number" placeholder="0" className="w-28 rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800" />
        </label>
        <button type="submit" className="rounded-md bg-brand-navy px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-navy-light dark:bg-brand-gold dark:text-brand-navy">
          Confirm &amp; create account
        </button>
      </form>

      <details className="mt-2">
        <summary className="cursor-pointer text-[11px] text-slate-400">View raw Slack message</summary>
        <pre className="mt-1 whitespace-pre-wrap rounded-md bg-white/60 p-2 text-[11px] text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">{signal.rawText}</pre>
      </details>
    </div>
  );
}

function PlacementCard({ signal, options }: { signal: Signal; options: FormOptions }) {
  const data = signal.parsedData as ParsedPlacement;

  return (
    <div className="rounded-lg border border-brand-gold/40 bg-brand-gold/5 p-4 dark:border-brand-gold/30 dark:bg-brand-gold/10">
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="rounded-full bg-brand-navy px-2 py-0.5 text-[10px] font-bold tracking-wide text-white uppercase dark:bg-brand-gold dark:text-brand-navy">
            Placement detected
          </span>
          <h3 className="font-display mt-1.5 text-lg text-slate-900 dark:text-white">{data.candidateName ?? "Candidate"} → {data.clientName ?? "client"}</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {data.startDate && <>Starts {data.startDate} · </>}
            {data.totalCompensation && <>Total comp {data.totalCompensation}</>}
          </p>
          {!signal.matchedAccount && <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400">No confident account match — pick the client below.</p>}
        </div>
        <DismissButton signalId={signal.id} />
      </div>

      <form action={confirmPlacementAction} className="mt-3 flex flex-wrap items-end gap-2 border-t border-brand-gold/30 pt-3">
        <input type="hidden" name="signalId" value={signal.id} />
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-slate-500 dark:text-slate-400">Client</span>
          <select name="accountId" required defaultValue={signal.matchedAccount?.id ?? ""} className="w-56 rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800">
            <option value="" disabled>
              Choose…
            </option>
            {options.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-slate-500 dark:text-slate-400">Start date</span>
          <input name="startDate" type="date" defaultValue={data.startDate ?? ""} className="rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800" />
        </label>
        <button type="submit" className="rounded-md bg-brand-navy px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-navy-light dark:bg-brand-gold dark:text-brand-navy">
          Confirm placement
        </button>
      </form>

      <details className="mt-2">
        <summary className="cursor-pointer text-[11px] text-slate-400">View raw Slack message</summary>
        <pre className="mt-1 whitespace-pre-wrap rounded-md bg-white/60 p-2 text-[11px] text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">{signal.rawText}</pre>
      </details>
    </div>
  );
}

export function PendingSignals({ signals, options }: { signals: Signal[]; options: FormOptions }) {
  if (signals.length === 0) return null;

  return (
    <Card className="border-brand-gold/50">
      <CardHeader>
        <h2 className="text-xs font-semibold tracking-wide text-slate-900 uppercase dark:text-slate-100">
          Needs Review <span className="font-mono text-slate-400">({signals.length})</span>
        </h2>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Detected from the team&apos;s deal-closed / placement Slack channel — nothing here is written until you confirm it.
        </p>
      </CardHeader>
      <CardBody className="space-y-3">
        {signals.map((signal) =>
          signal.type === "NEW_CLIENT" ? (
            <NewClientCard key={signal.id} signal={signal} options={options} />
          ) : (
            <PlacementCard key={signal.id} signal={signal} options={options} />
          )
        )}
      </CardBody>
    </Card>
  );
}
