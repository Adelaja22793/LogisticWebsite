import { useState, useEffect, useCallback } from "react";
import DataTable, { type Column } from "./DataTable";
import { loadCustomers, updateCustomer, deleteCustomer, type CustomerAccount } from "./adminStore";

function fmtDateTime(iso?: string) {
  if (!iso) return "Never";
  return new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function fmtDate(iso?: string) {
  if (!iso) return "never";
  return new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

type Mode = { kind: "edit" | "reset" | "delete"; id: string } | null;

export default function CustomersManager() {
  const [list, setList] = useState<CustomerAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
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

  const shown = list.filter((c) => filter === "all" || (filter === "suspended" ? c.suspended : !c.suspended));
  const suspendedCount = list.filter((c) => c.suspended).length;

  const input = "px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white";
  const small = "px-2 py-1 border border-[#d4cbbf] text-xs";

  const badge = (c: CustomerAccount) => (
    <span className={`px-2 py-1 text-xs rounded-sm font-medium whitespace-nowrap ${c.suspended ? "bg-red-100 text-red-700" : "bg-green-100 text-green-700"}`}>{c.suspended ? "Suspended" : "Active"}</span>
  );

  const actions = (c: CustomerAccount) => {
    const m = mode?.id === c.id ? mode.kind : null;
    if (m === "edit") return (
      <form className="flex gap-2 flex-wrap items-center" onSubmit={(e) => { e.preventDefault(); run(() => updateCustomer(c.id, { name: form.name, email: form.email }), `Saved ${form.name}'s details.`); }}>
        <input required autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={`${small} w-36`} placeholder="Full name" />
        <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={`${small} w-44`} placeholder="Email (optional)" />
        <button type="submit" disabled={busy} className="text-xs px-2 py-1 bg-[#0B1929] text-white disabled:opacity-60">Save</button>
        <button type="button" onClick={() => setMode(null)} className="text-xs px-2 py-1 border border-[#d4cbbf]">Cancel</button>
      </form>
    );
    if (m === "reset") return (
      <form className="flex gap-2 items-center" onSubmit={(e) => { e.preventDefault(); run(() => updateCustomer(c.id, { password: form.password }), `New password set for ${c.name}. Tell them the new password; they've been signed out everywhere.`); }}>
        <input required minLength={8} autoFocus autoComplete="off" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={`${small} mono w-36`} placeholder="new password" />
        <button type="submit" disabled={busy} className="text-xs px-2 py-1 bg-[#0B1929] text-white disabled:opacity-60">Save</button>
        <button type="button" onClick={() => setMode(null)} className="text-xs px-2 py-1 border border-[#d4cbbf]">Cancel</button>
      </form>
    );
    if (m === "delete") return (
      <div className="flex gap-2 items-center">
        <span className="text-xs text-red-600 whitespace-nowrap">Delete? Shipments are kept.</span>
        <button disabled={busy} onClick={() => run(() => deleteCustomer(c.id), `${c.name}'s account was deleted. Their shipments are kept.`)} className="text-xs px-2 py-1 bg-red-500 text-white">Yes</button>
        <button onClick={() => setMode(null)} className="text-xs px-2 py-1 border border-[#d4cbbf]">No</button>
      </div>
    );
    return (
      <div className="flex gap-1.5 flex-wrap md:flex-nowrap whitespace-nowrap">
        <button onClick={() => open("edit", c)} className="text-xs px-2.5 py-1.5 border border-[#d4cbbf] text-[#0B1929] hover:bg-[#F5F0E8]">Edit</button>
        <button onClick={() => open("reset", c)} className="text-xs px-2.5 py-1.5 bg-[#0B1929] text-white hover:bg-[#122138]">Reset Password</button>
        <button
          disabled={busy}
          onClick={() => run(() => updateCustomer(c.id, { suspended: !c.suspended }), c.suspended ? `${c.name} can sign in again.` : `${c.name} is suspended and has been signed out.`)}
          className="text-xs px-2.5 py-1.5 border border-[#d4cbbf] text-[#0B1929] hover:bg-[#F5F0E8]"
        >
          {c.suspended ? "Reactivate" : "Suspend"}
        </button>
        <button onClick={() => open("delete", c)} className="text-xs px-2.5 py-1.5 border border-red-200 text-red-500 hover:bg-red-50">Delete</button>
      </div>
    );
  };

  const columns: Column<CustomerAccount>[] = [
    { id: "name", header: "Customer", hideable: false, sort: (c) => c.name.toLowerCase(), csv: (c) => c.name, search: (c) => `${c.name} ${c.email}`,
      cell: (c) => <div><div className="text-[#0B1929] font-medium whitespace-nowrap">{c.name || "—"}</div><div className="text-xs text-[#4a5568]">{c.email || "No email"}</div></div> },
    { id: "status", header: "Status", sort: (c) => (c.suspended ? 1 : 0), csv: (c) => (c.suspended ? "Suspended" : "Active"), cell: badge },
    { id: "phone", header: "Phone", sort: (c) => c.id, csv: (c) => c.phone, search: (c) => `${c.phone} ${c.phone.replace(/\D/g, "")} ${c.id}`,
      cell: (c) => <span className="mono text-[#0B1929] whitespace-nowrap">{c.phone}</span> },
    { id: "email", header: "Email", defaultHidden: true, sort: (c) => c.email, csv: (c) => c.email, cell: (c) => <span className="text-[#4a5568]">{c.email || "—"}</span> },
    { id: "shipments", header: "Shipments", align: "right", sort: (c) => c.shipments, csv: (c) => c.shipments, cell: (c) => <span className="text-[#0B1929]">{c.shipments}</span> },
    { id: "registered", header: "Registered", sort: (c) => c.createdAt || "", csv: (c) => c.createdAt || "",
      cell: (c) => <span className="text-xs text-[#4a5568] mono whitespace-nowrap" title={fmtDateTime(c.createdAt)}>{fmtDate(c.createdAt)}</span> },
    { id: "last", header: "Last Sign-In", sort: (c) => c.lastLoginAt || "", csv: (c) => c.lastLoginAt || "",
      cell: (c) => <span className="text-xs text-[#4a5568] mono whitespace-nowrap" title={fmtDateTime(c.lastLoginAt)}>{c.lastLoginAt ? fmtDate(c.lastLoginAt) : "Never"}</span> },
    { id: "actions", header: "Actions", hideable: false, stickyRight: true, cell: actions },
  ];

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

      {notice && <div className="bg-green-50 border border-green-200 text-green-700 text-sm px-4 py-3 mb-4">{notice}</div>}
      {err && <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 mb-4">{err}</div>}

      <DataTable
        id="customers"
        exportName="hamsy-g-customers"
        rows={shown}
        columns={columns}
        rowKey={(c) => c.id}
        defaultSort={{ col: "registered", dir: "desc" }}
        searchPlaceholder="Search name, phone or email…"
        emptyText={loading ? "Loading customer accounts…" : list.length === 0 ? "No customer accounts yet. They appear here when customers click Register on the website." : "No accounts match these filters."}
        minWidth={980}
        filters={
          <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Filter by status" className={input}>
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        }
        mobileCard={(c) => (
          <div className="border border-[#d4cbbf] p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[#0B1929] font-medium">{c.name || "—"}</div>
                <div className="mono text-sm text-[#0B1929]">{c.phone}</div>
                <div className="text-xs text-[#4a5568]">{c.email || "No email"}</div>
              </div>
              {badge(c)}
            </div>
            <div className="text-xs text-[#4a5568] mt-2">{c.shipments} shipment{c.shipments === 1 ? "" : "s"} · Registered {fmtDate(c.createdAt)} · Last sign-in {fmtDate(c.lastLoginAt)}</div>
            <div className="mt-3">{actions(c)}</div>
          </div>
        )}
      />
    </div>
  );
}
