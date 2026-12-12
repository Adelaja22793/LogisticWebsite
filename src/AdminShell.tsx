// Admin portal frame: a sidebar on computers (collapsible), and on phones a top bar,
// a slide-out menu and a bottom bar with the most used pages.
import { useEffect, useState, type ReactNode } from "react";
import BrandLogo from "./BrandLogo";

export type IconName =
  | "dashboard" | "plus" | "package" | "inbox" | "tag" | "chart" | "globe" | "users" | "history"
  | "menu" | "close" | "logout" | "key" | "back" | "collapse" | "more" | "download" | "bank";

const PATHS: Record<IconName, string> = {
  dashboard: "M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z",
  plus: "M12 5v14M5 12h14",
  package: "M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8",
  inbox: "M22 12h-6l-2 3h-4l-2-3H2M5.5 5h13L22 12v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z",
  tag: "M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8zM7.5 7.5h.01",
  chart: "M3 3v18h18M7 15l4-4 3 3 6-6",
  bank: "M3 21h18M4 10h16M5 10v8M9.5 10v8M14.5 10v8M19 10v8M12 3l9 5H3z",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18",
  users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  history: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 3",
  menu: "M4 6h16M4 12h16M4 18h16",
  close: "M18 6 6 18M6 6l12 12",
  logout: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
  key: "M15.5 7.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0zM12 11v10M12 17h3M12 14h2",
  back: "M19 12H5M12 19l-7-7 7-7",
  collapse: "M15 18l-6-6 6-6",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  download: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3",
};

export function Icon({ name, size = 18, className = "" }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.8}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d={PATHS[name]} />
    </svg>
  );
}

export type ShellNavItem = { id: string; label: string; icon: IconName; badge?: number; count?: number };

const Logo = () => (
  <BrandLogo size={38} />
);

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

const COLLAPSE_KEY = "hgg_admin_nav_collapsed";

export default function AdminShell({ me, groups, tab, title, onTab, onExit, onLogout, onChangePassword, children }: {
  me: { name: string; username: string; role: string };
  groups: { title: string; items: ShellNavItem[] }[];
  tab: string;
  title: string;
  onTab: (id: any) => void;
  onExit: () => void;
  onLogout: () => void;
  onChangePassword?: () => void;
  children: ReactNode;
}) {
  const [drawer, setDrawer] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(COLLAPSE_KEY) === "1"; } catch { return false; }
  });
  const toggleCollapsed = () => setCollapsed((c) => {
    try { localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1"); } catch { /* ignore */ }
    return !c;
  });

  // Close the phone menu with Escape, and stop the page behind it from scrolling.
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setDrawer(false); };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [drawer]);

  const go = (id: string) => { onTab(id); setDrawer(false); window.scrollTo({ top: 0 }); };
  const items = groups.flatMap((g) => g.items);
  const enquiryBadge = items.find((i) => i.id === "enquiries")?.badge;

  const navList = (compact: boolean) => (
    <nav className="flex-1 overflow-y-auto py-4 space-y-5" aria-label="Admin sections">
      {groups.filter((g) => g.items.length).map((g) => (
        <div key={g.title}>
          {!compact && <div className="px-5 mb-1.5 text-[10px] tracking-[0.2em] uppercase text-white/35">{g.title}</div>}
          {compact && <div className="mx-4 mb-2 border-t border-white/10" />}
          <ul className="space-y-0.5 px-2">
            {g.items.map((i) => {
              const active = tab === i.id;
              return (
                <li key={i.id}>
                  <button
                    onClick={() => go(i.id)}
                    title={compact ? i.label : undefined}
                    aria-current={active ? "page" : undefined}
                    className={`relative w-full flex items-center gap-3 rounded-md text-sm transition-colors ${compact ? "justify-center h-11" : "px-3 py-2.5"} ${
                      active ? "bg-white/10 text-white" : "text-white/65 hover:text-white hover:bg-white/5"}`}
                  >
                    {active && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-[#C9A84C]" />}
                    <Icon name={i.icon} className={active ? "text-[#C9A84C]" : ""} />
                    {!compact && <span className="flex-1 text-left truncate">{i.label}</span>}
                    {!compact && i.badge ? <span className="min-w-5 h-5 px-1.5 rounded-full bg-[#C9A84C] text-[#0B1929] text-[11px] font-bold flex items-center justify-center">{i.badge}</span> : null}
                    {!compact && !i.badge && i.count ? <span className="text-[11px] text-white/35 mono">{i.count}</span> : null}
                    {compact && i.badge ? <span className="absolute top-1.5 right-2 w-2 h-2 rounded-full bg-[#C9A84C]" /> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  const userCard = (compact: boolean) => (
    <div className="border-t border-white/10 p-3 space-y-1">
      <div className={`flex items-center gap-3 px-2 py-2 ${compact ? "justify-center" : ""}`} title={compact ? `${me.name} · ${me.username === "admin" ? "developer" : me.role === "staff" ? "admin" : me.role}` : undefined}>
        <div className="w-9 h-9 shrink-0 rounded-full bg-[#C9A84C]/20 text-[#C9A84C] text-sm font-semibold flex items-center justify-center">{initials(me.name)}</div>
        {!compact && (
          <div className="min-w-0">
            <div className="text-white text-sm font-medium truncate">{me.name}</div>
            <div className="text-white/40 text-[11px] mono truncate">{me.username} · {me.username === "admin" ? "developer" : me.role === "staff" ? "admin" : me.role}</div>
          </div>
        )}
      </div>
      {[
        ...(onChangePassword ? [{ label: "Change password", icon: "key" as IconName, run: () => { setDrawer(false); onChangePassword(); } }] : []),
        { label: "Back to website", icon: "back" as IconName, run: onExit },
        { label: "Sign out", icon: "logout" as IconName, run: onLogout },
      ].map((a) => (
        <button key={a.label} onClick={a.run} title={compact ? a.label : undefined}
          className={`w-full flex items-center gap-3 rounded-md text-sm text-white/55 hover:text-white hover:bg-white/5 ${compact ? "justify-center h-10" : "px-3 py-2"}`}>
          <Icon name={a.icon} size={16} />{!compact && a.label}
        </button>
      ))}
    </div>
  );

  // Phone bottom bar: the four pages staff use most, plus the full menu.
  const bottom: (ShellNavItem | { id: "__more"; label: string; icon: IconName })[] = [
    ...(["dashboard", "shipments", "register", "enquiries", "reports", "finance"].map((id) => items.find((i) => i.id === id)).filter(Boolean) as ShellNavItem[]).slice(0, 5),
    { id: "__more", label: "More", icon: "more" },
  ];

  return (
    <div className="min-h-screen bg-[#F5F0E8] lg:flex">
      {/* Computer sidebar */}
      <aside className={`hidden lg:flex flex-col sticky top-0 h-screen bg-[#0B1929] transition-[width] duration-200 ${collapsed ? "w-[72px]" : "w-64"}`}>
        <div className={`flex items-center gap-3 h-16 border-b border-white/10 ${collapsed ? "justify-center" : "px-5"}`}>
          <Logo />
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-white text-sm font-semibold leading-tight">Hamsy-G Admin</div>
              <div className="text-[#C9A84C] text-[11px]">Staff access only</div>
            </div>
          )}
        </div>
        {navList(collapsed)}
        {userCard(collapsed)}
        <button onClick={toggleCollapsed} aria-label={collapsed ? "Expand menu" : "Collapse menu"}
          className="h-10 border-t border-white/10 text-white/40 hover:text-white flex items-center justify-center gap-2 text-xs">
          <Icon name="collapse" size={16} className={collapsed ? "rotate-180" : ""} />{!collapsed && "Collapse"}
        </button>
      </aside>

      <div className="flex-1 min-w-0">
        {/* Phone and tablet top bar */}
        <header className="lg:hidden sticky top-0 z-40 bg-[#0B1929] h-14 px-3 flex items-center gap-3">
          <button onClick={() => setDrawer(true)} aria-label="Open menu" className="relative w-10 h-10 flex items-center justify-center text-white">
            <Icon name="menu" size={22} />
            {enquiryBadge ? <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#C9A84C]" /> : null}
          </button>
          <div className="flex-1 min-w-0">
            <div className="text-white text-sm font-semibold truncate">{title}</div>
            <div className="text-[#C9A84C] text-[10px] tracking-widest uppercase">Hamsy-G Admin</div>
          </div>
          <div className="w-8 h-8 rounded-full bg-[#C9A84C]/20 text-[#C9A84C] text-xs font-semibold flex items-center justify-center">{initials(me.name)}</div>
        </header>

        {/* Computer page header */}
        <div className="hidden lg:flex items-center justify-between h-16 px-8 bg-white border-b border-[#d4cbbf]">
          <div className="text-sm text-[#4a5568]">Admin <span className="mx-1.5 text-[#d4cbbf]">/</span><span className="text-[#0B1929] font-medium">{title}</span></div>
          {items.some((i) => i.id === "register") && (
            <button onClick={() => go("register")} className="btn-gold inline-flex items-center gap-2 px-4 py-2 text-sm rounded-sm font-semibold">
              <Icon name="plus" size={16} /> New Shipment
            </button>
          )}
        </div>

        <main className="pb-24 lg:pb-0">{children}</main>
      </div>

      {/* Phone slide-out menu */}
      <div className={`lg:hidden fixed inset-0 z-50 ${drawer ? "" : "pointer-events-none"}`} aria-hidden={!drawer}>
        <div onClick={() => setDrawer(false)} className={`absolute inset-0 bg-black/50 transition-opacity ${drawer ? "opacity-100" : "opacity-0"}`} />
        <aside role="dialog" aria-label="Menu"
          className={`absolute inset-y-0 left-0 w-[84%] max-w-xs bg-[#0B1929] flex flex-col shadow-2xl transition-transform duration-200 ${drawer ? "translate-x-0" : "-translate-x-full"}`}>
          <div className="flex items-center gap-3 h-14 px-4 border-b border-white/10">
            <Logo />
            <div className="flex-1 min-w-0">
              <div className="text-white text-sm font-semibold">Hamsy-G Admin</div>
              <div className="text-[#C9A84C] text-[11px]">Staff access only</div>
            </div>
            <button onClick={() => setDrawer(false)} aria-label="Close menu" className="w-10 h-10 flex items-center justify-center text-white/70"><Icon name="close" size={20} /></button>
          </div>
          <div className="flex-1 overflow-y-auto flex flex-col">
            {navList(false)}
            {userCard(false)}
          </div>
        </aside>
      </div>

      {/* Phone bottom bar */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[#d4cbbf] grid grid-cols-5 pb-[env(safe-area-inset-bottom)]" aria-label="Quick links">
        {bottom.map((i) => {
          const isRegister = i.id === "register";
          const active = tab === i.id;
          return (
            <button key={i.id} onClick={() => (i.id === "__more" ? setDrawer(true) : go(i.id))}
              className={`relative flex flex-col items-center justify-center gap-0.5 h-16 text-[10px] font-medium ${active ? "text-[#0B1929]" : "text-[#4a5568]"}`}>
              {isRegister ? (
                <span className="-mt-6 w-12 h-12 rounded-full bg-[#C9A84C] text-[#0B1929] flex items-center justify-center shadow-lg ring-4 ring-white"><Icon name="plus" size={22} /></span>
              ) : (
                <Icon name={i.icon} size={20} className={active ? "text-[#C9A84C]" : ""} />
              )}
              <span>{isRegister ? "Register" : i.id === "shipments" ? "Shipments" : i.label}</span>
              {"badge" in i && i.badge ? <span className="absolute top-2 left-1/2 ml-2 min-w-4 h-4 px-1 rounded-full bg-[#C9A84C] text-[#0B1929] text-[9px] font-bold flex items-center justify-center">{i.badge}</span> : null}
              {active && !isRegister && <span className="absolute top-0 inset-x-5 h-[3px] rounded-b bg-[#C9A84C]" />}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
