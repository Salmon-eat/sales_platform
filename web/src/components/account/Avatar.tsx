import type { Account } from "@/lib/types";

/** The person's photo (from Google sign-in) or, without one, the first letter of their name. */
export function Avatar({ account, size }: { account: Account; size: number }) {
  const style = { width: size, height: size };
  if (account.avatar) {
    return <img className="avatar" src={account.avatar} alt="" width={size} height={size} style={style} referrerPolicy="no-referrer" />;
  }
  const letter = (account.name || account.email || "?").trim().charAt(0).toUpperCase();
  return (
    <span className="avatar avatar--letter" style={{ ...style, fontSize: size * 0.42 }} aria-hidden>
      {letter}
    </span>
  );
}
