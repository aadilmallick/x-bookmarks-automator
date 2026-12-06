/**
 * Live eval: run the tagger over a fixed fixture and print its metrics.
 *
 * The unit suite proves the pipeline is correct; this answers the other
 * question — did a prompt change make the output better? It is deliberately
 * outside `vitest`, because it spends real model credits and takes about a
 * minute.
 *
 *   set -a && . ./.env && set +a
 *   bun scripts/ai-eval.ts
 *
 * `server-only` throws outside an RSC graph, so create a stub first:
 *   mkdir -p node_modules/server-only && \
 *   printf '{"name":"server-only","main":"index.js"}' > node_modules/server-only/package.json && \
 *   printf 'export {};' > node_modules/server-only/index.js
 * and delete the directory afterwards.
 *
 * Read the output as two numbers per batch: coverage (did it label everything)
 * and distinct tags per bookmark (is the vocabulary reusable). `evaluateTagRun`
 * names the failures; a healthy run prints "ok".
 */
import { tagBookmarkBatch } from "@/lib/ai/tagger";
import { evaluateTagRun, tagBatchMetrics } from "@/lib/ai/eval";
import type { DigestBookmark } from "@/lib/ai/plan";

const FIXTURE: DigestBookmark[] = [
  { id: "e1", author: "@karpathy", text: "A thread on how transformers attend to context, with the math behind scaled dot-product attention.", linkCount: 1, folder: null },
  { id: "e2", author: "@simonw", text: "Practical RAG: chunking strategies, embeddings, and why reranking beats a bigger context window.", linkCount: 2, folder: null },
  { id: "e3", author: "@levelsio", text: "I raised prices 3x and churn went down. Here is the email I sent to every customer.", linkCount: 0, folder: null },
  { id: "e4", author: "@dhh", text: "Cold outreach that works: one specific observation, one short ask, no deck.", linkCount: 0, folder: null },
  { id: "e5", author: "@patio11", text: "How to price a SaaS product for a market that has never bought software before.", linkCount: 1, folder: null },
  { id: "e6", author: "@swyx", text: "Agent evaluation harnesses are the missing infrastructure layer for shipping LLM products.", linkCount: 1, folder: null },
  { id: "e7", author: "@amasad", text: "We rewrote our editor in Rust and cut cold start from 4s to 300ms.", linkCount: 0, folder: null },
  { id: "e8", author: "@rauchg", text: "Edge functions, streaming and the end of the request/response monolith.", linkCount: 2, folder: null },
  { id: "e9", author: "@naval", text: "Specific knowledge cannot be trained for; it is found by following genuine curiosity.", linkCount: 0, folder: null },
  { id: "e10", author: "@shl", text: "Retention is the only growth metric that compounds. Everything else is a leaky bucket.", linkCount: 0, folder: null },
  { id: "e11", author: "@eugeneyan", text: "Fine-tuning vs prompting: a decision table with cost, latency and quality columns.", linkCount: 1, folder: null },
  { id: "e12", author: "@bentossell", text: "Launched on Product Hunt today. Here is what the first 24 hours taught me about positioning.", linkCount: 1, folder: null },
];

async function main(): Promise<void> {
  const startedAt = Date.now();
  const tagged = await tagBookmarkBatch({
    bookmarks: FIXTURE,
    vocabulary: ["ai", "saas", "growth"],
  });
  const batch = tagged?.batch ?? null;
  const ms = Date.now() - startedAt;

  const metrics = tagBatchMetrics(batch, FIXTURE, ["ai", "saas", "growth"]);
  const failures = evaluateTagRun(metrics);

  console.log(
    JSON.stringify(
      {
        ms,
        tokens: tagged?.tokens ?? null,
        covered: `${metrics.covered}/${metrics.bookmarks}`,
        coverage: Number(metrics.coverage.toFixed(2)),
        tags: metrics.tags,
        distinctTags: metrics.distinctTags,
        reuse: metrics.reusedTags,
        created: metrics.newTags,
        tagsPerBookmark: Number(metrics.tagsPerBookmark.toFixed(2)),
        distinctPerBookmark: Number(metrics.distinctPerBookmark.toFixed(2)),
        verdict: failures.length === 0 ? "ok" : failures,
      },
      null,
      2,
    ),
  );

  if (failures.length > 0) process.exitCode = 1;
}

void main();
