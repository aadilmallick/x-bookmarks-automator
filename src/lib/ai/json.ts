/**
 * Pull a JSON object out of a model response.
 *
 * Free Gateway models vary in how much they wrap JSON in prose or fences, and
 * some do not support structured-output modes at all. This is the tolerant
 * reader used by the planner and the tagger: both ask for bare JSON and both
 * occasionally get a fenced block or a sentence of prose around it.
 * Validation still happens afterwards with Zod — this only extracts.
 */
export function extractJsonObject(text: string): unknown | null {
  if (!text) return null;

  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const candidate = fenced?.[1] ?? text;

  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end <= start) return null;

  try {
    return JSON.parse(candidate.slice(start, end + 1)) as unknown;
  } catch {
    return null;
  }
}

/** Shape instructions appended to the prompt on the fallback path. */
export const JSON_OUTPUT_CONTRACT = [
  'Return ONLY a JSON object, no prose and no code fences, matching:',
  '{"items":[{"bookmarkId":string,',
  '"existingFolderId":string|null,',
  '"suggestedNewFolder":{"name":string,"description":string,"color":"#6366f1"}|null,',
  '"tags":string[],',
  '"eisenhowerQuadrant":"do_now"|"schedule"|"delegate"|"archive",',
  '"summary":string}]}',
].join(" ");
