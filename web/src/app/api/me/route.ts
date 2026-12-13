import { NextResponse } from "next/server";

import { accountFetch, getAccount } from "@/lib/account";
import { GUEST, type Me, toMeAccount } from "@/lib/me";
import { PRIVATE_NO_STORE } from "@/lib/private-response";

/** The visitor's own state for the shared header and buttons. Public pages leave it out of their HTML
 * (so the HTML is the same for everybody); the browser asks here after the page loads. */
export async function GET() {
  const account = toMeAccount(await getAccount());
  const unread = account
    ? ((await accountFetch<{ messages: number }>("/my/unread").catch(() => null))?.messages ?? 0)
    : 0;
  const me: Me = account ? { account, unread } : GUEST;
  return NextResponse.json(me, { headers: PRIVATE_NO_STORE });
}
