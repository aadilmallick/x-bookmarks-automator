/**
 * Slug helpers shared by folders, tags, and AI-suggested taxonomy.
 *
 * Slugs are the join key for deduplication, so they must be stable and
 * deterministic: the same human label always yields the same slug.
 */

/** Lowercase, ASCII-only, hyphen-separated. Unicode letters are transliterated where possible. */
export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // strip combining accents
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** Normalize a model-suggested tag into kebab-case, enforcing length bounds. */
export function normalizeTag(raw: string): string {
  return slugify(raw).slice(0, 40);
}

/**
 * Normalize, dedupe and clamp a list of tags.
 * AI output is untrusted, so this is the last line of defence before a write.
 */
export function normalizeTagList(raw: readonly string[], min = 1, max = 4): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const candidate of raw) {
    if (typeof candidate !== "string") continue;
    const tag = normalizeTag(candidate);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length === max) break;
  }
  return out.slice(0, Math.max(min, out.length));
}

/** Title-case a slug for display: "machine-learning" -> "Machine Learning". */
export function slugToLabel(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/** A slug that is guaranteed non-empty, with a stable fallback. */
export function safeSlug(input: string, fallback = "untitled"): string {
  const slug = slugify(input);
  return slug.length > 0 ? slug : fallback;
}
