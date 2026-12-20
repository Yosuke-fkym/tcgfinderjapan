import { NextResponse } from "next/server";
import { createAuthClient } from "@/lib/supabase/serverAuth";
import { privateJson } from "@/lib/http/privateResponse";

export type AdminAuthResult =
  | { ok: true; userId: string }
  | { ok: false; response: NextResponse };

/**
 * Verifies the current request has an authenticated Supabase session
 * whose `users.role` equals `"admin"` (mirrors proxy.ts authorization logic).
 */
export async function requireAdmin(): Promise<AdminAuthResult> {
  try {
    const supabase = await createAuthClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        ok: false,
        response: privateJson(
          { error: "Authentication required." },
          { status: 401 },
        ),
      };
    }

    const { data: profile, error: profileError } = await supabase
      .from("users")
      .select("role")
      .eq("id", user.id)
      .single();

    if (profileError || !profile || profile.role !== "admin") {
      return {
        ok: false,
        response: privateJson(
          { error: "Admin access required." },
          { status: 403 },
        ),
      };
    }

    return { ok: true, userId: user.id };
  } catch {
    return {
      ok: false,
      response: privateJson(
        { error: "Authentication required." },
        { status: 401 },
      ),
    };
  }
}

export async function isAdminUser(): Promise<boolean> {
  const result = await requireAdmin();
  return result.ok;
}
