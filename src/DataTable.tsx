// A reusable admin data table: search, sortable columns, paging, show/hide columns,
// CSV export, optional row selection, and a card layout on phones.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

export type Column<T> = {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** Value used for sorting. Leave out to make the column unsortable. */
  sort?: (row: T) => string | number;
  /** Text written to the CSV export. Leave out to skip the column in the export. */
  csv?: (row: T) => string | number;
  /** Text searched by the search box. */
  search?: (row: T) => string;
  className?: string;
  /** false: always shown, cannot be hidden. */
  hideable?: boolean;
  defaultHidden?: boolean;
  align?: "left" | "right";
  /** Keeps the column visible at the right edge while the table scrolls sideways. */
  stickyRight?: boolean;
};

const PAGE_SIZES = [10, 25, 50, 100];

function toCsv(rows: (string | number)[][]): string {
  return rows.map((r) => r.map((v) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(",")).join("\n");
}

const Chevron = ({ dir }: { dir: "asc" | "desc" | null }) => (
  <svg viewBox="0 0 10 14" width="8" height="12" aria-hidden="true" className="inline-block ml-1.5 align-[-1px]">
    <path d="M5 1 9 5H1z" fill="currentColor" opacity={dir === "asc" ? 1 : 0.25} />
    <path d="M5 13 1 9h8z" fill="currentColor" opacity={dir === "desc" ? 1 : 0.25} />
  </svg>
);

export default function DataTable<T>({
  id, rows, columns, rowKey, searchPlaceholder = "Search…", filters, emptyText = "Nothing to show.",
  defaultSort, selectable, selected, onSelectedChange, bulkBar, mobileCard, exportName, rowClassName, minWidth = 900,
}: {
  /** Remembers page size and hidden columns per table. */
  id: string;
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  searchPlaceholder?: string;
  /** Extra filter controls shown in the toolbar. */
  filters?: ReactNode;
  emptyText?: string;
  defaultSort?: { col: string; dir: "asc" | "desc" };
  selectable?: boolean;
  selected?: Set<string>;
  onSelectedChange?: (s: Set<string>) => void;
  /** Shown above the table when rows are selected. */
  bulkBar?: ReactNode;
  /** How a row looks on a phone. Without it, the table scrolls sideways. */
  mobileCard?: (row: T, check: ReactNode) => ReactNode;
  exportName?: string;
  rowClassName?: (row: T) => string;
  minWidth?: number;
}) {
  const store = (k: string) => `hgg_dt_${id}_${k}`;
  const read = <V,>(k: string, fallback: V): V => {
    try { const v = localStorage.getItem(store(k)); return v ? (JSON.parse(v) as V) : fallback; } catch { return fallback; }
  };
  const write = (k: string, v: unknown) => { try { localStorage.setItem(store(k), JSON.stringify(v)); } catch { /* ignore */ } };

  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ col: string; dir: "asc" | "desc" } | null>(defaultSort ?? null);
  const [pageSize, setPageSize] = useState<number>(() => read("size", 25));
  const [page, setPage] = useState(0);
  const [hidden, setHidden] = useState<string[]>(() => read("hidden", columns.filter((c) => c.defaultHidden).map((c) => c.id)));
  const [colsOpen, setColsOpen] = useState(false);
  const colsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!colsOpen) return;
    const close = (e: MouseEvent) => { if (!colsRef.current?.contains(e.target as Node)) setColsOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [colsOpen]);

  const visible = columns.filter((c) => !hidden.includes(c.id));
  const q = query.trim().toLowerCase();

  const filtered = useMemo(() => {
    const list = q ? rows.filter((r) => columns.some((c) => c.search?.(r).toLowerCase().includes(q))) : rows;
    if (!sort) return list;
    const col = columns.find((c) => c.id === sort.col);
    if (!col?.sort) return list;
    const m = sort.dir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      const x = col.sort!(a), y = col.sort!(b);
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * m;
    });
  }, [rows, columns, q, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages - 1);
  const shown = filtered.slice(current * pageSize, current * pageSize + pageSize);
  useEffect(() => { setPage(0); }, [q, rows.length, pageSize]);

  const toggleSort = (col: Column<T>) => {
    if (!col.sort) return;
    setSort((s) => (!s || s.col !== col.id ? { col: col.id, dir: "asc" } : s.dir === "asc" ? { col: col.id, dir: "desc" } : null));
  };
  const toggleHidden = (cid: string) => setHidden((h) => { const n = h.includes(cid) ? h.filter((x) => x !== cid) : [...h, cid]; write("hidden", n); return n; });

  const sel = selected ?? new Set<string>();
  const allFilteredSelected = filtered.length > 0 && filtered.every((r) => sel.has(rowKey(r)));
  const toggleAll = () => {
    const n = new Set(sel);
    if (allFilteredSelected) filtered.forEach((r) => n.delete(rowKey(r))); else filtered.forEach((r) => n.add(rowKey(r)));
    onSelectedChange?.(n);
  };
  const toggleOne = (k: string) => { const n = new Set(sel); if (n.has(k)) n.delete(k); else n.add(k); onSelectedChange?.(n); };
  const check = (r: T) => (
    <input type="checkbox" checked={sel.has(rowKey(r))} onChange={() => toggleOne(rowKey(r))} aria-label={`Select ${rowKey(r)}`} className="w-4 h-4 accent-[#C9A84C] cursor-pointer" />
  );

  const exportCsv = () => {
    const cols = columns.filter((c) => c.csv);
    const csv = toCsv([cols.map((c) => c.header), ...filtered.map((r) => cols.map((c) => c.csv!(r)))]);
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `${exportName || id}-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const btn = "inline-flex items-center gap-1.5 px-3 py-2 border border-[#d4cbbf] bg-white text-sm text-[#0B1929] rounded-sm hover:border-[#C9A84C]";
  const from = filtered.length ? current * pageSize + 1 : 0;
  const to = Math.min(filtered.length, (current + 1) * pageSize);

  // Page buttons: first, last, and two either side of the current page.
  const pageList: (number | "…")[] = [];
  for (let i = 0; i < pages; i++) {
    if (i === 0 || i === pages - 1 || Math.abs(i - current) <= 1) pageList.push(i);
    else if (pageList[pageList.length - 1] !== "…") pageList.push("…");
  }

  return (
    <div>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="relative w-full md:w-72">
          <svg viewBox="0 0 24 24" width="16" height="16" className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9aa1ac]" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={searchPlaceholder} aria-label="Search"
            className="w-full pl-9 pr-8 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white focus:outline-none focus:border-[#C9A84C]" />
          {query && <button onClick={() => setQuery("")} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 text-[#9aa1ac] hover:text-[#0B1929] px-1">×</button>}
        </div>
        {filters}
        <div className="flex gap-2 md:ml-auto">
          <div className="relative" ref={colsRef}>
            <button onClick={() => setColsOpen((o) => !o)} className={btn} aria-expanded={colsOpen}>
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true"><path d="M4 5h16M4 12h16M4 19h16" /><circle cx="9" cy="5" r="1.6" fill="white" /><circle cx="15" cy="12" r="1.6" fill="white" /><circle cx="7" cy="19" r="1.6" fill="white" /></svg>
              Columns
            </button>
            {colsOpen && (
              <div className="absolute right-0 mt-1 z-30 w-56 bg-white border border-[#d4cbbf] shadow-lg py-2">
                <div className="px-3 pb-1.5 text-[10px] uppercase tracking-widest text-[#4a5568]">Show columns</div>
                {columns.filter((c) => c.hideable !== false).map((c) => (
                  <label key={c.id} className="flex items-center gap-2.5 px-3 py-1.5 text-sm text-[#0B1929] hover:bg-[#F5F0E8] cursor-pointer">
                    <input type="checkbox" checked={!hidden.includes(c.id)} onChange={() => toggleHidden(c.id)} className="w-4 h-4 accent-[#C9A84C]" />
                    {c.header}
                  </label>
                ))}
              </div>
            )}
          </div>
          <button onClick={exportCsv} disabled={!filtered.length} className={`${btn} disabled:opacity-50`}>
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 21h16" /></svg>
            CSV
          </button>
        </div>
      </div>

      {sel.size > 0 && bulkBar}

      {filtered.length === 0 ? (
        <div className="text-center py-16 text-[#4a5568] text-sm border border-dashed border-[#d4cbbf]">{q ? `No results for “${query.trim()}”.` : emptyText}</div>
      ) : (
        <>
          {/* Phone cards */}
          {mobileCard && (
            <div className="md:hidden space-y-3">
              {selectable && (
                <label className="flex items-center gap-2 text-xs text-[#4a5568] px-1">
                  <input type="checkbox" checked={allFilteredSelected} onChange={toggleAll} className="w-4 h-4 accent-[#C9A84C]" /> Select all {filtered.length}
                </label>
              )}
              {shown.map((r) => <div key={rowKey(r)}>{mobileCard(r, selectable ? check(r) : null)}</div>)}
            </div>
          )}

          {/* Table */}
          <div className={`${mobileCard ? "hidden md:block" : ""} overflow-x-auto border border-[#d4cbbf]/70`}>
            <table className="w-full text-sm" style={{ minWidth }}>
              <thead className="bg-[#F5F0E8]/70">
                <tr className="border-b border-[#d4cbbf]">
                  {selectable && (
                    <th className="pl-4 pr-2 py-3 w-8">
                      <input type="checkbox" checked={allFilteredSelected} onChange={toggleAll} aria-label="Select all shown" className="w-4 h-4 accent-[#C9A84C] cursor-pointer" />
                    </th>
                  )}
                  {visible.map((c) => {
                    const dir = sort?.col === c.id ? sort.dir : null;
                    return (
                      <th key={c.id} scope="col" aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : undefined}
                        className={`${c.stickyRight ? "sticky right-0 bg-[#F8F5EF] shadow-[-10px_0_10px_-10px_rgba(11,25,41,0.25)]" : ""} px-3 py-3 text-[11px] tracking-widest uppercase font-medium text-[#4a5568] whitespace-nowrap ${c.align === "right" ? "text-right" : "text-left"}`}>
                        {c.sort ? (
                          <button onClick={() => toggleSort(c)} className={`uppercase tracking-widest hover:text-[#0B1929] ${dir ? "text-[#0B1929]" : ""}`}>
                            {c.header}<Chevron dir={dir} />
                          </button>
                        ) : c.header}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={rowKey(r)} className={`border-b border-[#d4cbbf]/40 hover:bg-[#F5F0E8]/60 transition-colors ${sel.has(rowKey(r)) ? "bg-[#faf5e8]" : ""} ${rowClassName?.(r) ?? ""}`}>
                    {selectable && <td className="pl-4 pr-2 py-3">{check(r)}</td>}
                    {visible.map((c) => (
                      <td key={c.id} className={`${c.stickyRight ? "sticky right-0 bg-white shadow-[-10px_0_10px_-10px_rgba(11,25,41,0.25)]" : ""} px-3 py-3 align-middle ${c.align === "right" ? "text-right" : ""} ${c.className ?? ""}`}>{c.cell(r)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Footer: count, page size, pages */}
          <div className="flex flex-wrap items-center justify-between gap-3 mt-4 text-sm text-[#4a5568]">
            <div className="flex items-center gap-3">
              <span>Showing <b className="text-[#0B1929]">{from}–{to}</b> of <b className="text-[#0B1929]">{filtered.length}</b>{q && rows.length !== filtered.length ? ` (from ${rows.length})` : ""}</span>
              <select value={pageSize} onChange={(e) => { const n = Number(e.target.value); setPageSize(n); write("size", n); }} aria-label="Rows per page"
                className="border border-[#d4cbbf] bg-white px-2 py-1 text-sm">
                {PAGE_SIZES.map((n) => <option key={n} value={n}>{n} / page</option>)}
              </select>
            </div>
            {pages > 1 && (
              <div className="flex items-center gap-1">
                <button onClick={() => setPage(current - 1)} disabled={current === 0} aria-label="Previous page" className="w-9 h-9 border border-[#d4cbbf] bg-white disabled:opacity-40">‹</button>
                {pageList.map((p, i) => p === "…" ? <span key={`e${i}`} className="px-1">…</span> : (
                  <button key={p} onClick={() => setPage(p)} aria-current={p === current ? "page" : undefined}
                    className={`min-w-9 h-9 px-2 border ${p === current ? "bg-[#0B1929] text-white border-[#0B1929]" : "bg-white border-[#d4cbbf] text-[#0B1929]"}`}>{p + 1}</button>
                ))}
                <button onClick={() => setPage(current + 1)} disabled={current >= pages - 1} aria-label="Next page" className="w-9 h-9 border border-[#d4cbbf] bg-white disabled:opacity-40">›</button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
