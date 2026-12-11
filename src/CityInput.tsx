// A city box with type-ahead: after two letters it suggests matching cities from the list.
// Any city can still be typed, for places that aren't on the list.
import { useId, useMemo, useState } from "react";

export default function CityInput({ value, onChange, cities, required, placeholder = "Type a city…", className = "", ariaLabel }: {
  value: string;
  onChange: (v: string) => void;
  cities: string[] | null;
  required?: boolean;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();

  const matches = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!cities || q.length < 2) return [];
    const starts: string[] = [], words: string[] = [], contains: string[] = [];
    for (const c of cities) {
      const l = c.toLowerCase();
      if (l === q) continue;
      if (l.startsWith(q)) starts.push(c);
      else if (l.split(/[\s(-]+/).some((w) => w.startsWith(q))) words.push(c);
      else if (l.includes(q)) contains.push(c);
    }
    return [...starts, ...words, ...contains].slice(0, 40);
  }, [value, cities]);

  const show = open && matches.length > 0;
  const pick = (c: string) => { onChange(c); setOpen(false); };

  return (
    <div className="relative">
      <input
        required={required}
        value={value}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(0); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (!show) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % matches.length); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a - 1 + matches.length) % matches.length); }
          else if (e.key === "Enter" || e.key === "Tab") { if (e.key === "Enter") e.preventDefault(); pick(matches[active]); }
          else if (e.key === "Escape") setOpen(false);
        }}
        role="combobox"
        aria-expanded={show}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label={ariaLabel}
        autoComplete="off"
        className={className}
        placeholder={cities ? placeholder : "Enter city"}
      />
      {show && (
        <ul id={listId} role="listbox" className="absolute z-30 left-0 right-0 mt-1 bg-white border border-[#d4cbbf] shadow-lg max-h-64 overflow-y-auto">
          {matches.map((c, i) => {
            const q = value.trim().toLowerCase();
            const at = c.toLowerCase().indexOf(q);
            return (
              <li
                key={c}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => { e.preventDefault(); pick(c); }}
                onMouseEnter={() => setActive(i)}
                className={`px-3 py-2 text-sm cursor-pointer ${i === active ? "bg-[#F5F0E8] text-[#0B1929]" : "text-[#0B1929]"}`}
              >
                {at >= 0 ? <>{c.slice(0, at)}<strong className="text-[#9a7b2e]">{c.slice(at, at + q.length)}</strong>{c.slice(at + q.length)}</> : c}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
