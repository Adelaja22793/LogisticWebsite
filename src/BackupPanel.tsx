// Owners download a copy of every record as one file, so nothing is lost if data is deleted by mistake.
import { useEffect, useState } from "react";
import { downloadBackup, loadBackupStatus, type BackupInfo } from "./adminStore";

const REMIND_AFTER_DAYS = 7;

const daysSince = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
const when = (iso: string) => {
  const d = daysSince(iso);
  const date = new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return `${d === 0 ? "Today" : d === 1 ? "Yesterday" : `${d} days ago`} · ${date}`;
};

const COUNT_LABELS: [string, string][] = [
  ["shipments", "Shipments"], ["enquiries", "Enquiries"], ["customerProfiles", "Customer profiles"],
  ["staff", "Staff accounts"], ["activityEntries", "Activity log entries"],
];

export default function BackupPanel() {
  const [last, setLast] = useState<BackupInfo | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => { loadBackupStatus().then(setLast).catch(() => setLast(null)); }, []);

  const run = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await downloadBackup();
      setMsg({ ok: true, text: `Saved ${r.fileName} to your downloads. Keep it somewhere safe, such as Google Drive or a flash drive.` });
      setLast(await loadBackupStatus().catch(() => null));
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Could not create the backup." });
    } finally { setBusy(false); }
  };

  const overdue = !last || daysSince(last.at) >= REMIND_AFTER_DAYS;
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="serif text-3xl text-[#0B1929] mb-1">Backup</h1>
        <p className="text-[#4a5568] text-sm">Download a copy of everything once a week. If anything is ever deleted by mistake, this file is used to put it back.</p>
      </div>

      <div className="bg-white border border-[#d4cbbf] p-6 space-y-5">
        <div className={`px-4 py-3 border text-sm ${last === undefined ? "border-[#d4cbbf] text-[#4a5568]" : overdue ? "bg-amber-50 border-amber-300 text-amber-900" : "bg-green-50 border-green-200 text-green-800"}`}>
          <div className="text-[11px] uppercase tracking-wide opacity-80 mb-0.5">Last backup</div>
          {last === undefined ? "Checking…" : last ? <><strong>{when(last.at)}</strong> by {last.by}{overdue && " · time for a new one"}</> : <strong>No backup yet. Download your first one now.</strong>}
        </div>

        <button onClick={run} disabled={busy} className="btn-gold w-full sm:w-auto px-6 py-3 text-sm rounded-sm disabled:opacity-60 inline-flex items-center justify-center gap-2">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" /></svg>
          {busy ? "Preparing your backup…" : "Download backup"}
        </button>
        {msg && <p className={`text-sm ${msg.ok ? "text-green-700" : "text-red-600"}`}>{msg.text}</p>}

        {last?.counts && (
          <div>
            <div className="text-[11px] text-[#4a5568] uppercase tracking-wide mb-2">In the last backup</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {COUNT_LABELS.map(([k, l]) => (
                <div key={k} className="bg-[#F5F0E8] px-3 py-2">
                  <div className="serif text-xl text-[#0B1929]">{(last.counts[k] ?? 0).toLocaleString()}</div>
                  <div className="text-[11px] text-[#4a5568]">{l}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="bg-white border border-[#d4cbbf] p-6 text-sm text-[#4a5568] space-y-2">
        <div className="text-[#0B1929] font-medium">What's in the file</div>
        <p>All shipments, payments, costs, enquiries, customer profiles, staff accounts, shipping rates, website details and the activity log.</p>
        <p>Delivery photos and signatures stay in photo storage and aren't in the file, which keeps it small.</p>
        <p className="text-amber-800">The file contains customer details and staff sign-in data. Don't share it or send it to anyone outside the company.</p>
      </div>
    </div>
  );
}

/** Dashboard nudge for owners when the last backup is a week old or there isn't one. */
export function BackupReminder({ onOpen }: { onOpen: () => void }) {
  const [last, setLast] = useState<BackupInfo | null | undefined>(undefined);
  useEffect(() => { loadBackupStatus().then(setLast).catch(() => setLast(undefined)); }, []);
  if (last === undefined || (last && daysSince(last.at) < REMIND_AFTER_DAYS)) return null;
  return (
    <button onClick={onOpen} className="w-full text-left mb-6 bg-amber-50 border border-amber-300 px-5 py-4 flex items-center justify-between gap-4">
      <span className="text-amber-900 text-sm">
        <strong>{last ? `Last backup was ${daysSince(last.at)} days ago.` : "You haven't downloaded a backup yet."}</strong> Download one so nothing is lost if data is deleted by mistake.
      </span>
      <span className="text-amber-800 text-xs font-semibold uppercase tracking-wide flex-shrink-0">Back up →</span>
    </button>
  );
}
