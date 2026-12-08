import logo from "./assets/logo-128.png";

/** The Hamsy-G Global Logistics round logo. */
export default function BrandLogo({ size = 40, className = "" }: { size?: number; className?: string }) {
  return (
    <img
      src={logo}
      width={size}
      height={size}
      alt="Hamsy-G Global Logistics"
      className={`rounded-full shrink-0 flex-shrink-0 ring-1 ring-[#C9A84C]/40 ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
