import { afterEach, describe, expect, it, vi } from "vitest";
import { appUrl, optionalEnv, requireEnv } from "@/lib/env";

/**
 * `appUrl()` is the single source of the deployment origin: the X OAuth redirect,
 * both Stripe return URLs and the same-origin allow-list derive from it. These
 * tests pin the three cases that matter operationally.
 */
describe("appUrl", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns the configured origin without a trailing slash", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://x-bookmarks-automator.vercel.app/");
    expect(appUrl()).toBe("https://x-bookmarks-automator.vercel.app");
  });

  it("strips repeated trailing slashes", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://example.com///");
    expect(appUrl()).toBe("https://example.com");
  });

  it("falls back to localhost outside production", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    vi.stubEnv("NODE_ENV", "development");
    expect(appUrl()).toBe("http://localhost:3000");
  });

  it("throws in production instead of silently using localhost", () => {
    // A production deploy that lost the variable would send Stripe customers to
    // http://localhost:3000 and hand X a redirect URI it has never seen; failing
    // on the first request is the cheaper outcome.
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(() => appUrl()).toThrow(/NEXT_PUBLIC_APP_URL/);
  });
});

describe("env accessors", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("treats an empty or whitespace value as absent", () => {
    vi.stubEnv("SOME_OPTIONAL", "   ");
    expect(optionalEnv("SOME_OPTIONAL")).toBeUndefined();
    expect(optionalEnv("NEVER_SET_ANYWHERE")).toBeUndefined();
  });

  it("names the missing variable when a required one is absent", () => {
    vi.stubEnv("SOME_REQUIRED", "");
    expect(() => requireEnv("SOME_REQUIRED")).toThrow(/SOME_REQUIRED/);
  });
});
