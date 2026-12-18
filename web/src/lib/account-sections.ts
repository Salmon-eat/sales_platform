import type { Candidate, Chat } from "@/lib/types";

/** The parts of the account page, in the order of its side menu. */
export const ACCOUNT_SECTIONS = [
  "overview",
  "profile",
  "ads",
  "saved",
  "messages",
  "requests",
  "notifications",
  "settings",
] as const;
export type AccountSection = (typeof ACCOUNT_SECTIONS)[number];

/** What a visitor who has not signed in can open: the lists this browser keeps. */
export const GUEST_SECTIONS: readonly AccountSection[] = ["overview", "saved", "requests"];

// links made before the side menu name the old tabs (?tab=chats in the header, ?tab=applied in the
// bottom bar, in sent letters too)
const OLD_TABS: Record<string, AccountSection> = { chats: "messages", applied: "requests" };

/** The section an address asks for; an unknown or missing one, or one a guest cannot open, is the
 * overview. */
export function accountSection(tab: string | undefined, signedIn: boolean): AccountSection {
  const key = tab ? (OLD_TABS[tab] ?? tab) : "overview";
  const section = (ACCOUNT_SECTIONS as readonly string[]).includes(key) ? (key as AccountSection) : "overview";
  return signedIn || GUEST_SECTIONS.includes(section) ? section : "overview";
}

export function accountSectionHref(accountPath: string, section: AccountSection): string {
  return section === "overview" ? accountPath : `${accountPath}?tab=${section}`;
}

/** One line of "recent activity": a message in a chat, or someone answering one of my job ads. */
export type Activity = {
  type: "message" | "candidate";
  at: string;
  who: string;
  title: string;
  /** messages not read yet in that chat */
  unread: number;
};

/** The newest things that happened around the person, from the chats and the candidates already loaded
 * for the page, newest first. A chat counts once, by its last message. */
export function recentActivity(chats: readonly Chat[], candidates: readonly Candidate[], limit = 5): Activity[] {
  const lines: Activity[] = [
    ...chats.map((c) => ({ type: "message" as const, at: c.last_at, who: c.other_name, title: c.listing_title, unread: c.unread })),
    ...candidates.map((c) => ({ type: "candidate" as const, at: c.created_at, who: c.name, title: c.listing_title, unread: 0 })),
  ];
  return lines.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, limit);
}
