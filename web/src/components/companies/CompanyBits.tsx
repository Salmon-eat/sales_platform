import { BadgeCheck, Building2 } from "lucide-react";

/** A firm's logo, or a building icon when it has none; the frame and size come from the caller's class. */
export function CompanyLogo({ logo, className, size }: { logo: string | null; className: string; size: number }) {
  return (
    <span className={className}>{logo ? <img src={logo} alt="" /> : <Building2 size={size} aria-hidden />}</span>
  );
}

/** "Verified": staff have seen the firm's papers. The hint says so on hover. */
export function VerifiedBadge({ label, hint, size = 13 }: { label: string; hint: string; size?: number }) {
  return (
    <span className="badge badge--active" title={hint}>
      <BadgeCheck size={size} aria-hidden /> {label}
    </span>
  );
}
