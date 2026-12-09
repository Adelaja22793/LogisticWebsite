// Round icon links to the company's social media accounts. Only accounts filled in under Website Details show.
import { activeSocials, type SiteContact, type SocialKey } from "./siteContact";

function Icon({ k }: { k: SocialKey }) {
  const common = { width: 18, height: 18, viewBox: "0 0 24 24", "aria-hidden": true } as const;
  switch (k) {
    case "facebook":
      return (
        <svg {...common} fill="currentColor">
          <path d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 3.9v2.3H8v3h2.5V21h3z" />
        </svg>
      );
    case "instagram":
      return (
        <svg {...common} fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.3" cy="6.7" r="0.6" fill="currentColor" stroke="none" />
        </svg>
      );
    case "x":
      return (
        <svg {...common} fill="currentColor">
          <path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L1.8 3h6.4l4.4 5.8L17.8 3zm-1.1 16.2h1.7L7.3 4.7H5.5l11.2 14.5z" />
        </svg>
      );
    case "tiktok":
      return (
        <svg {...common} fill="currentColor">
          <path d="M16.6 5.8A4.3 4.3 0 0 1 15.5 3h-3.1v12.4a2.6 2.6 0 1 1-2.6-2.6c.3 0 .5 0 .8.1V9.7a5.7 5.7 0 1 0 4.9 5.7V9.1a7.3 7.3 0 0 0 4.3 1.4V7.4a4.3 4.3 0 0 1-3.2-1.6z" />
        </svg>
      );
    case "linkedin":
      return (
        <svg {...common} fill="currentColor">
          <rect x="4" y="9" width="3.2" height="11" />
          <circle cx="5.6" cy="5.6" r="1.9" />
          <path d="M10 9h3.1v1.6c.5-.9 1.7-1.9 3.5-1.9 3.3 0 3.9 2.2 3.9 5V20h-3.2v-5.6c0-1.3 0-3-1.9-3s-2.2 1.4-2.2 2.9V20H10V9z" />
        </svg>
      );
    case "youtube":
      return (
        <svg {...common} fill="currentColor">
          <path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8zM10 15V9l5.2 3L10 15z" />
        </svg>
      );
  }
}

export default function SocialLinks({ contact, tone = "dark" }: { contact: SiteContact; tone?: "dark" | "light" }) {
  const items = activeSocials(contact);
  if (!items.length) return null;
  const cls = tone === "dark"
    ? "border-white/20 text-white/70 hover:text-[#0B1929] hover:bg-[#C9A84C] hover:border-[#C9A84C]"
    : "border-[#d4cbbf] text-[#0B1929] hover:bg-[#C9A84C] hover:border-[#C9A84C]";
  return (
    <div className="flex flex-wrap gap-2.5">
      {items.map((s) => (
        <a
          key={s.key}
          href={s.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={s.label}
          title={s.label}
          className={`w-9 h-9 rounded-full border flex items-center justify-center transition-colors ${cls}`}
        >
          <Icon k={s.key} />
        </a>
      ))}
    </div>
  );
}
