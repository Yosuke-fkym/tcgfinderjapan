import { isValidUuid } from "@/lib/articles/access";

const POSITIVE_INT_RE = /^\d+$/;

export const MAX_ADMIN_PAGE_SIZE = 100;
export const MAX_CSV_IMPORT_ROWS = 500;
export const MAX_SEARCH_LENGTH = 100;

/**
 * Validates either a UUID or a positive integer string ID.
 * Required because some tables (e.g. shop_photos) use numeric IDs while others use UUIDs.
 */
export function isValidRecordId(id: unknown): id is string {
  if (typeof id === "number" && Number.isInteger(id) && id > 0) {
    return true;
  }
  if (typeof id !== "string") return false;
  const trimmed = id.trim();
  if (!trimmed) return false;
  return isValidUuid(trimmed) || POSITIVE_INT_RE.test(trimmed);
}

/**
 * Parses and clamps pagination query params without breaking normal defaults.
 */
export function parsePaginationParams(
  rawPage: string | null,
  rawPageSize: string | null,
  defaultPageSize = 20,
): { page: number; pageSize: number; from: number; to: number } {
  const parsedPage = Number(rawPage ?? "1");
  const parsedSize = Number(rawPageSize ?? String(defaultPageSize));

  const page =
    Number.isFinite(parsedPage) && parsedPage >= 1
      ? Math.floor(parsedPage)
      : 1;
  const pageSize =
    Number.isFinite(parsedSize) && parsedSize >= 1
      ? Math.min(MAX_ADMIN_PAGE_SIZE, Math.floor(parsedSize))
      : defaultPageSize;

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  return { page, pageSize, from, to };
}

/**
 * Strips PostgREST `.or()` filter syntax delimiters so user search text cannot
 * inject additional filter predicates while preserving normal EN/JP searches.
 */
export function sanitizeSearchFilter(raw: string | null): string {
  if (!raw) return "";
  return raw
    .trim()
    .slice(0, MAX_SEARCH_LENGTH)
    .replace(/[,()\\]/g, "");
}

/**
 * Returns true if value is empty/null/undefined (optional field) OR an http(s) URL.
 */
export function isSafeOptionalHttpUrl(value: unknown): boolean {
  if (value === null || value === undefined || value === "") return true;
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed === "") return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Copies only explicitly allowlisted keys present (not undefined) on `source`.
 */
export function pickAllowedFields<T extends readonly string[]>(
  source: Record<string, unknown>,
  allowedKeys: T,
): Record<string, unknown> {
  const picked: Record<string, unknown> = {};
  for (const key of allowedKeys) {
    if (Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined) {
      picked[key] = source[key];
    }
  }
  return picked;
}

/**
 * Extracts active product flag labels matching existing CardForm / ShopForm behavior.
 */
export function extractProductFlags(body: Record<string, unknown>): string[] {
  const flags: string[] = [];
  if (body.vintage) flags.push("Vintage");
  if (body.psa) flags.push("PSA");
  if (body.box) flags.push("BOX");
  if (body.pokémon) flags.push("Pokémon");
  if (body.onepiece) flags.push("ONE PIECE");
  if (body.cashonly) flags.push("Cash only");
  if (body.dragonball) flags.push("DRAGON BALL");
  if (body.cardsaccepted) flags.push("Cards accepted");
  return [...new Set(flags)];
}
