import { translateShop } from "@/lib/translateShops";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { isValidRecordId } from "@/lib/admin/validation";

export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const shopId = body?.shopId;
    const overwrite = body?.overwrite ?? false;

    if (!isValidRecordId(shopId)) {
      return Response.json(
        { success: false, error: "Invalid shopId." },
        { status: 400 },
      );
    }

    if (typeof overwrite !== "boolean") {
      return Response.json(
        { success: false, error: "overwrite must be a boolean." },
        { status: 400 },
      );
    }

    const result = await translateShop(shopId, overwrite);

    return Response.json(result);
  } catch (error) {
    console.error("Translation API Error:", error);

    return Response.json(
      {
        success: false,
        error: "Translation failed.",
      },
      {
        status: 500,
      },
    );
  }
}