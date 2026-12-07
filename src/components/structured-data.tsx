/**
 * JSON-LD emitter.
 *
 * A Server Component with no state: `graph` is a plain object from `@/lib/seo`.
 * `<` is escaped because a raw `</script>` inside the data would otherwise close
 * the tag — the values are ours today, but the helper stays safe if a description
 * ever gains a bracket.
 */
export function StructuredData({ graph }: { graph: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(graph).replace(/</g, "\\u003c") }}
    />
  );
}
