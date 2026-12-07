import { useState, useEffect, useCallback } from "react";
import { loadCustomers, updateCustomer, deleteCustomer, type CustomerAccount } from "./adminStore";

function fmtDateTime(iso?: string) {
  if (!iso) return "Never";
  return new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

type Mode = { kind: "edit" | "reset" | "delete"; id: string } | null;

export default function CustomersManager({ onOpenShipments }: { onOpenShipments?: (phone: string) => void }) {
  const [list, setList] = useState<CustomerAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "suspended">("all");
  const [mode, setMode] = useState<Mode>(null);
  const [form, setForm] = useState({ name: "", email: "", password: "" });

  const refresh = useCallback(() => {
    setLoading(true);
    loadCustomers()
      .then((l) => { setList(l); setErr(""); })
      .catch((e) => setErr(e instanceof Error ? e.message : "Could not load customer accounts."))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const run = async (fn: () => Promise<unknown>, success: string) => {
    setBusy(true);
    setErr("");
    setNotice("");
    try {
      await fn();
      setNotice(success);
      setMode(null);
      refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const open = (kind: "edit" | "reset" | "delete", c: CustomerAccount) => {
    setMode({ kind, id: c.id });
    setForm({ name: c.name, email: c.email, password: "" });
    setNotice("");
    setErr("");
  };

  const q = search.trim().toLowerCase();
  const qd = q.replace(/\D/g, "");
  const shown = list
    .filter((c) => filter === "all" || (filter === "suspended" ? c.suspended : !c.suspended))
    .filter((c) => !q || c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q) || (qd.length >= 3 && (c.id.includes(qd) || c.phone.replace(/\D/g, "").includes(qd))));
  const suspendedCount = list.filter((c) => c.suspended).length;

  const input = "px-3 py-2 border border-[#d4cbbf] text-sm rounded-sm bg-white";

  return (
    <div>
      <div className="flex items-center justify-between mb-6 gap-4 flex-wrap">
        <div>
          <h1 className="serif text-3xl text-[#0B1929]">Customer Accounts</h1>
          <p className="text-[#4a5568] text-sm mt-1">Customers who registered on the website. They sign in with their phone number and password.</p>
        </div>
        <button onClick={refresh} className="px-4 py-2 text-xs border border-[#d4cbbf] text-[#4a5568]">Refresh</button>
      </div>

      <div className="grid grid-cols-3 gap-3 mb-5">
        {[
          { label: "Total accounts", value: list.length },
          { label: "Active", value: list.length - suspendedCount },
          { label: "Suspended", value: suspendedCount },
        ].map((s) => (
          <div key={s.label} className="border border-[#d4cbbf] bg-[#F5F0E8]/50 px-4 py-3">
            <div className="text-[11px] text-[#4a5568] uppercase tracking-wide">{s.label}</div>
            <div className="serif text-2xl text-[#0B1929]">{s.value}</div>
          </div>
        ))}
      </div>

      <div className="flex gap-2 flex-wrap mb-4">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, phone or email…" className={`${input} w-full md:w-80`} />
        {(["all", "active", "suspended"] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`px-4 py-2 text-xs font-medium border capitalize ${filter === f ? "bg-[#0B1929] text-white border-[#0B1929]" : "border-[#d4cbbf] text-[#4a5568]"}`}>{f}</button>
        ))}
      </div>

      {notice && <div className="bg-green-50 border border-green-200 text-green-700 text-sm px-4 py-3 mb-4">{notice}</div>}
      {err && <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 mb-4">{err}</div>}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="border-b border-[#d4cbbf] text-left text-xs text-[#4a5568] uppercase tracking-wide">
              <th className="pb-3 pr-3 font-medium">Customer</th>
              <th className="pb-3 pr-3 font-medium">Phone</th>
              <th className="pb-3 pr-3 font-medium">Shipments</th>
              <th className="pb-3 pr-3 font-medium">Registered</th>
              <th className="pb-3 pr-3 font-medium">Last Sign-In</th>
              <th className="pb-3 pr-3 font-medium">Status</th>
              <th className="pb-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => {
              const m = mode?.id === c.id ? mode.kind : null;
              return (
                <tr key={c.id} className="border-b border-[#d4cbbf]/50 align-top">
                  <td className="py-3 pr-3">
                    {m === "edit" ? (
                      <div className="flex flex-col gap-2 w-56">
                        <input autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={input} placeholder="Full name" />
                        <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={input} placeholder="Email (optional)" />
                      </div>
                    ) : (
                      <>
                        <div className="text-[#0B1929] font-medium">{c.name || "—"}</div>
                        <div className="text-xs text-[#4a5568]">{c.email || "No email"}</div>
                      </>
                    )}
                  </td>
                  <td className="py-3 pr-3 mono text-[#0B1929] whitespace-nowrap">{c.phone}</td>
                  <td className="py-3 pr-3">
                    {c.shipments > 0 && onOpenShipments ? (
                      <button onClick={() => onOpenShipments(c.phone)} className="text-[#C9A84C] hover:underline">{c.shipments}</button>
                    ) : (
                      <span className="text-[#4a5568]">{c.shipments}</span>
                    )}
                  </td>
                  <td className="py-3 pr-3 text-xs text-[#4a5568] mono whitespace-nowrap">{fmtDateTime(c.createdAt)}</td>
                  <td className="py-3 pr-3 text-xs text-[#4a5568] mono whitespace-nowrap">{fmtDateTime(c.lastLoginAt)}</td>
                  <td className="py-3 pr-3">
                    <span className={`px-2 py-1 text-xs rounded-sm font-medium ${c.suspended ? "bg-red-100 text-red-700" : "bg-green-100 text-green-700"}`}>{c.suspended ? "Suspended" : "Active"}</span>
                  </td>
                  <td className="py-3">
                    {m === "edit" ? (
                      <div className="flex gap-2">
                        <button disabled={busy} onClick={() => run(() => updateCustomer(c.id, { name: form.name, email: form.email }), `Saved ${form.name}'s details.`)} className="text-xs px-3 py-1.5 bg-[#0B1929] text-white disabled:opacity-60">Save</button>
                        <button onClick={() => setMode(null)} className="text-xs px-3 py-1.5 border border-[#d4cbbf]">Cancel</button>
                      </div>
                    ) : m === "reset" ? (
                      <form
                        className="flex gap-2"
                        onSubmit={(e) => { e.preventDefault(); run(() => updateCustomer(c.id, { password: form.password }), `New password set for ${c.name}. Tell them the new password; they've been signed out everywhere.`); }}
                      >
                        <input required minLength={8} autoFocus autoComplete="off" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="px-2 py-1 border border-[#d4cbbf] text-xs mono w-36" placeholder="new password" />
                        <button type="submit" disabled={busy} className="text-xs px-2 py-1 bg-[#0B1929] text-white disabled:opacity-60">Save</button>
                        <button type="button" onClick={() => setMode(null)} className="text-xs px-2 py-1 border border-[#d4cbbf]">Cancel</button>
                      </form>
                    ) : m === "delete" ? (
                      <div className="flex gap-2 items-center">
                        <span className="text-xs text-red-600">Delete this account? Shipments are kept.</span>
                        <button disabled={busy} onClick={() => run(() => deleteCustomer(c.id), `${c.name}'s account was deleted. Their shipments are kept.`)} className="text-xs px-2 py-1 bg-red-500 text-white">Yes</button>
                        <button onClick={() => setMode(null)} className="text-xs px-2 py-1 border border-[#d4cbbf]">No</button>
                      </div>
                    ) : (
                      <div className="flex gap-2 flex-wrap">
                        <button onClick={() => open("edit", c)} className="text-xs px-3 py-1.5 border border-[#d4cbbf] text-[#0B1929] hover:bg-[#F5F0E8]">Edit</button>
                        <button onClick={() => open("reset", c)} className="text-xs px-3 py-1.5 bg-[#0B1929] text-white hover:bg-[#122138]">Reset Password</button>
                        <button
                          disabled={busy}
                          onClick={() => run(() => updateCustomer(c.id, { suspended: !c.suspended }), c.suspended ? `${c.name} can sign in again.` : `${c.name} is suspended and has been signed out.`)}
                          className="text-xs px-3 py-1.5 border border-[#d4cbbf] text-[#0B1929] hover:bg-[#F5F0E8]"
                        >
                          {c.suspended ? "Reactivate" : "Suspend"}
                        </button>
                        <button onClick={() => open("delete", c)} className="text-xs px-3 py-1.5 border border-red-200 text-red-500 hover:bg-red-50">Delete</button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {loading && list.length === 0 && <div className="text-center py-10 text-[#4a5568] text-sm">Loading customer accounts…</div>}
        {!loading && list.length === 0 && !err && (
          <div className="text-center py-10 text-[#4a5568] text-sm">No customer accounts yet. They appear here when customers click <strong>Register</strong> on the website.</div>
        )}
        {!loading && list.length > 0 && shown.length === 0 && <div className="text-center py-10 text-[#4a5568] text-sm">No accounts match your search.</div>}
      </div>
    </div>
  );
}
