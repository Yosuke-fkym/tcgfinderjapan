import { supabaseAdmin } from "@/lib/supabase/admin";
import { createAuthClient } from "@/lib/supabase/serverAuth";

export async function POST(req: Request) {
  try {
    const supabase = await createAuthClient();
    const body = await req.json().catch(() => null);
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const name = typeof body?.name === "string" ? body.name.trim() : "";

    if (!email || !password) {
      return Response.json(
        { error: "Email and password are required." },
        { status: 400 },
      );
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          name,
        },
      },
    });

    if (error) {
      return Response.json({ error: error.message }, { status: 400 });
    }

    if (!data.user) {
      return Response.json(
        { error: "Failed to create account. Please try again." },
        { status: 500 },
      );
    }

    // Supabase returns an obfuscated user with empty identities when email already exists
    // and email confirmation is enabled; avoid overwriting or deleting that existing account.
    const isNewAuthUser =
      Array.isArray(data.user.identities) && data.user.identities.length > 0;

    if (!isNewAuthUser) {
      return Response.json(
        { error: "An account with this email already exists." },
        { status: 409 },
      );
    }

    const { error: userError } = await supabaseAdmin.from("users").insert({
      id: data.user.id,
      email: data.user.email,
      name: name || "user",
    });

    if (userError) {
      console.error("USER INSERT ERROR:", userError);

      // Only roll back the newly created auth user on non-duplicate profile insert errors.
      if (userError.code !== "23505") {
        const { error: rollbackError } = await supabaseAdmin.auth.admin.deleteUser(
          data.user.id,
        );
        if (rollbackError) {
          console.error("AUTH SIGNUP ROLLBACK ERROR:", rollbackError);
        }
      } else {
        return Response.json(
          { error: "An account with this email already exists." },
          { status: 409 },
        );
      }

      return Response.json(
        { error: "Failed to create user profile. Please try again." },
        { status: 500 },
      );
    }

    return Response.json({ success: true });
  } catch (err) {
    console.error("POST /api/auth/signup error:", err);
    return Response.json(
      { error: "Failed to create account. Please try again." },
      { status: 500 },
    );
  }
}