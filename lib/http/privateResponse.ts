import { NextResponse } from "next/server";

export const PRIVATE_NO_STORE_HEADER = "private, no-store";

/**
 * Returns a JSON response explicitly marked non-cacheable by shared caches/CDNs.
 * Use for authenticated admin endpoints and unlocked protected content.
 */
export function privateJson<T>(data: T, init?: ResponseInit): NextResponse<T> {
  const headers = new Headers(init?.headers);
  headers.set("Cache-Control", PRIVATE_NO_STORE_HEADER);
  return NextResponse.json(data, {
    ...init,
    headers,
  });
}
