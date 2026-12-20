export const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const MIME_TO_EXTENSION: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

export const ALLOWED_IMAGE_MIME_TYPES = Object.keys(MIME_TO_EXTENSION);

function matchesMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;

  switch (mimeType) {
    case "image/jpeg":
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case "image/png":
      return (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    case "image/gif":
      return (
        buffer[0] === 0x47 &&
        buffer[1] === 0x49 &&
        buffer[2] === 0x46 &&
        buffer[3] === 0x38 &&
        (buffer[4] === 0x37 || buffer[4] === 0x39) &&
        buffer[5] === 0x61
      );
    case "image/webp":
      return (
        buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
        buffer.subarray(8, 12).toString("ascii") === "WEBP"
      );
    default:
      return false;
  }
}

export type ValidatedImageResult =
  | { ok: true; buffer: Buffer; mimeType: string; extension: string }
  | { ok: false; status: number; error: string };

/**
 * Validates an uploaded raster image (JPEG, PNG, WebP, GIF only — SVG disallowed).
 * Checks declared MIME type, byte size, and magic-byte signature.
 */
export async function validateImageUpload(
  file: File,
): Promise<ValidatedImageResult> {
  const extension = MIME_TO_EXTENSION[file.type];
  if (!extension) {
    return {
      ok: false,
      status: 415,
      error: "Only JPEG, PNG, WebP, and GIF images are allowed.",
    };
  }

  if (file.size <= 0) {
    return {
      ok: false,
      status: 400,
      error: "Uploaded file is empty.",
    };
  }

  if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
    return {
      ok: false,
      status: 413,
      error: "Image must be 5 MB or smaller.",
    };
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  if (buffer.length > MAX_IMAGE_UPLOAD_BYTES) {
    return {
      ok: false,
      status: 413,
      error: "Image must be 5 MB or smaller.",
    };
  }

  if (!matchesMagicBytes(buffer, file.type)) {
    return {
      ok: false,
      status: 415,
      error: "Uploaded file content does not match the declared image type.",
    };
  }

  return {
    ok: true,
    buffer,
    mimeType: file.type,
    extension,
  };
}
