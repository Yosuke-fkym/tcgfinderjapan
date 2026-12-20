// app/api/admin/articles/media/upload/route.ts

import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { validateImageUpload } from "@/lib/articles/uploadValidation";
import { NextResponse } from "next/server";

const BUCKET = "article-images"; // Supabase bucket name
const FOLDER = "blogImages";     // Folder inside bucket

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const formData = await request.formData();
    const file = formData.get("image");

    if (!file || typeof file === "string") {
      return NextResponse.json(
        { error: "'image' field is required." },
        { status: 400 },
      );
    }

    const validated = await validateImageUpload(file);
    if (!validated.ok) {
      return NextResponse.json(
        { error: validated.error },
        { status: validated.status },
      );
    }

    const uniqueName = `${Date.now()}-${Math.random().toString(36).slice(2)}.${validated.extension}`;
    const storagePath = `${FOLDER}/${uniqueName}`;

    const { error: uploadError } = await supabaseAdmin.storage
      .from(BUCKET)
      .upload(storagePath, validated.buffer, {
        contentType: validated.mimeType,
        upsert: false,
        cacheControl: "3600",
      });

    if (uploadError) {
      console.error("Supabase upload error:", uploadError);
      return NextResponse.json(
        { error: "Storage upload failed: " + uploadError.message },
        { status: 500 },
      );
    }

    const { data: urlData } = supabaseAdmin.storage
      .from(BUCKET)
      .getPublicUrl(storagePath);

    return NextResponse.json({
      url: urlData.publicUrl,
      path: storagePath,
      filename: uniqueName,
      size: validated.buffer.length,
      type: validated.mimeType,
    });
  } catch (err) {
    console.error("Upload route error:", err);
    return NextResponse.json(
      { error: "Server error. Please try again." },
      { status: 500 },
    );
  }
}