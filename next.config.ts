import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "pbs.twimg.com" },
      { protocol: "https", hostname: "abs.twimg.com" },
      { protocol: "https", hostname: "*.supabase.co" },
    ],
  },
  /**
   * The Strands SDK statically imports the AWS Bedrock runtime. We only use its
   * Vercel-model adapter, so keep it external instead of bundling ~10 MB of AWS
   * client code into every server chunk that touches the planner.
   */
  serverExternalPackages: ["@strands-agents/sdk"],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

// `withWorkflow` enables the "use workflow" / "use step" directives and
// generates the durable-run route handlers under .well-known/workflow.
export default withWorkflow(nextConfig);
