import { type NextRequest, NextResponse } from "next/server";

import { accountToken } from "@/lib/account";

const API_URL = process.env.API_INTERNAL_URL ?? "http://localhost:8000";
// three photos already made smaller in the browser, in base64, and the form; the API checks each one
const MAX_BYTES = 18 * 1024 * 1024;

/**
 * A viewing or quote request to the ad's author. It goes through here, not a server action: the photos
 * make the body bigger than an action takes, and only the server can read the session cookie.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const token = await accountToken();
  if (!token) return NextResponse.json({ detail: "signed_out" }, { status: 401 });

  const { id } = await params;
  if (!/^\d+$/.test(id)) return NextResponse.json({ detail: "bad_id" }, { status: 400 });
  const lang = request.nextUrl.searchParams.get("lang") ?? "es";
  if (!/^[a-z]{2}$/.test(lang)) return NextResponse.json({ detail: "bad_lang" }, { status: 400 });

  const body = await request.arrayBuffer();
  if (body.byteLength > MAX_BYTES) return NextResponse.json({ detail: "photo" }, { status: 413 });

  const response = await fetch(`${API_URL}/v1/my/listings/${id}/requests?lang=${lang}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body,
  });
  return new NextResponse(await response.text(), {
    status: response.status,
    headers: { "Content-Type": "application/json" },
  });
}
