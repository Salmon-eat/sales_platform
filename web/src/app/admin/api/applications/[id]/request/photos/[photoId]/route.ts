import { type NextRequest, NextResponse } from "next/server";

import { getToken } from "@/lib/auth";

const API_URL = process.env.API_INTERNAL_URL ?? "http://localhost:8000";

/** A photo of the work a quote request shows, for staff only; private, so never cached. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string; photoId: string }> }) {
  const { id, photoId } = await params;
  const token = await getToken();
  if (!token) return NextResponse.json({ detail: "Not authenticated" }, { status: 401 });
  if (!/^\d+$/.test(id) || !/^\d+$/.test(photoId)) return NextResponse.json({ detail: "Not found" }, { status: 404 });
  const res = await fetch(`${API_URL}/v1/admin/applications/${id}/request/photos/${photoId}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok) return NextResponse.json({ detail: "error" }, { status: res.status });
  return new NextResponse(res.body, {
    headers: {
      "Content-Type": "image/jpeg",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
