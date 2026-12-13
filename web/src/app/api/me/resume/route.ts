import { NextResponse, type NextRequest } from "next/server";

import { getResume } from "@/app/[locale]/resume-actions";
import { asLocale } from "@/i18n/routing";
import { getAccount } from "@/lib/account";
import type { MeResume } from "@/lib/me";
import { PRIVATE_NO_STORE } from "@/lib/private-response";

/** The CV kept in the account, for the one-press "apply" box on a vacancy; null for a guest or no CV. */
export async function GET(request: NextRequest) {
  const lang = asLocale(request.nextUrl.searchParams.get("lang") ?? "");
  // both by this request's cookie: the owner is the account the CV belongs to
  const [account, resume] = await Promise.all([getAccount(), getResume(lang)]);
  const summary: MeResume | null =
    account && resume ? { ownerId: account.id, title: resume.title, hasFile: Boolean(resume.file_name) } : null;
  return NextResponse.json(summary, { headers: PRIVATE_NO_STORE });
}
