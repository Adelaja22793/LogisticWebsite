import { parseRoute } from "./routeFormat";

/** A route shown the standard way: destination in full, with "NG → GB" codes underneath. */
export default function RouteLabel({ route, dark = false }: { route: string; dark?: boolean }) {
  const p = parseRoute(route);
  const badge = `inline-flex items-center justify-center min-w-[28px] px-1 py-px text-[10px] font-semibold tracking-wider mono border ${dark ? "border-white/20 text-white/70" : "border-[#d4cbbf] text-[#4a5568] bg-white"}`;
  return (
    <div className="min-w-[180px]">
      <div className={`font-medium whitespace-nowrap ${dark ? "text-white" : "text-[#0B1929]"}`}>
        {p.from} <span className={dark ? "text-[#C9A84C]" : "text-[#C9A84C]"}>→</span> {p.to}
      </div>
      {(p.fromCode || p.toCode) && (
        <div className="flex items-center gap-1.5 mt-1" aria-hidden="true">
          <span className={badge}>{p.fromCode ?? "—"}</span>
          <span className={`text-[10px] ${dark ? "text-white/40" : "text-[#4a5568]"}`}>to</span>
          <span className={badge}>{p.toCode ?? "—"}</span>
        </div>
      )}
    </div>
  );
}
