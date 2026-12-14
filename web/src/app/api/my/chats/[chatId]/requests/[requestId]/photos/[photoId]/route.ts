import { NextResponse } from "next/server";

import { accountToken } from "@/lib/account";

const API_URL = process.env.API_INTERNAL_URL ?? "http://localhost:8000";

type Params = { chatId: string; requestId: string; photoId: string };

/** A request's photo for one of the two sides of the chat: the API checks who asks, by their token. */
export async function GET(_request: Request, { params }: { params: Promise<Params> }) {
  const token = await accountToken();
  if (!token) return new NextResponse(null, { status: 401 });
  const { chatId, requestId, photoId } = await params;
  if (![chatId, requestId, photoId].every((part) => /^\d+$/.test(part))) {
    return new NextResponse(null, { status: 400 });
  }
  const response = await fetch(
    `${API_URL}/v1/my/chats/${chatId}/requests/${requestId}/photos/${photoId}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!response.ok) return new NextResponse(null, { status: response.status });
  return new NextResponse(await response.arrayBuffer(), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
