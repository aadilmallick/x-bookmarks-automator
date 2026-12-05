/**
 * `server-only` throws when imported outside a React Server Component graph.
 * Vitest runs in plain Node, so the alias in vitest.config.ts points here.
 * The real guard still applies in `next build`.
 */
export {};
