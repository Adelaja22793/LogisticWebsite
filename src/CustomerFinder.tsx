// Register Shipment: search customers' online accounts by phone, name or email and fill in their details.
import { useEffect, useId, useState } from "react";
import { lookupCustomers, type CustomerMatch } from "./adminStore";

export default function CustomerFinder({ onPick }: { onPick: (c: CustomerMatch) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<CustomerMatch[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const listId = useId();

  useEffect(() => {
    const t = q.trim();
    if (t.length < 3) { setResults(null); setErr(""); return; }
    let live = true;
    setBusy(true);
    const timer = setTimeout(() => {
      lookupCustomers(t)
        .then((r) => { if (live) { setResults(r); setErr(""); } })
        .catch((e) => { if (live) setErr(e instanceof Error ? e.message : "Could not search."); })
        .finally(() => { if (live) setBusy(false); });
    }, 300);
    return () => { live = false; clearTimeout(timer); };
  }, [q]);

  const pick = (c: CustomerMatch) => { onPick(c); setQ(""); setResults(null); };

  return (
    <div className="relative">
      <label htmlFor={listId + "-q"} className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Find customer account</label>
      <input
        id={listId + "-q"}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white"
        placeholder="Search by phone number, name or email"
        autoComplete="off"
        role="combobox"
        aria-expanded={!!results}
        aria-controls={listId}
      />
      {(results || busy || err) && q.trim().length >= 3 && (
        <div id={listId} className="absolute z-20 left-0 right-0 mt-1 bg-white border border-[#d4cbbf] shadow-lg max-h-72 overflow-y-auto">
          {err && <div className="px-3 py-2.5 text-sm text-red-500">{err}</div>}
          {!err && busy && !results && <div className="px-3 py-2.5 text-sm text-[#4a5568]">Searching…</div>}
          {!err && results && results.length === 0 && (
            <div className="px-3 py-2.5 text-sm text-[#4a5568]">No account found. Fill in the details below; the customer can create an account later.</div>
          )}
          {!err && results?.map((c) => (
            <button key={c.digits} type="button" onClick={() => pick(c)} className="w-full text-left px-3 py-2.5 hover:bg-[#F5F0E8] border-b border-[#d4cbbf]/50 last:border-0">
              <div className="text-sm text-[#0B1929] font-medium">{c.name}{c.suspended && <span className="ml-2 text-[10px] text-red-600 uppercase">Suspended</span>}</div>
              <div className="text-xs text-[#4a5568]">{c.phone}{c.email && ` · ${c.email}`}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
