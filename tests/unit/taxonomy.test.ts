import { describe, expect, it } from "vitest";
import { normalizeTag, normalizeTagList, safeSlug, slugToLabel, slugify } from "@/lib/slug";
import {
  PLAN_LIMITS,
  isActiveSubscription,
  limitsFor,
  syncBudget,
  tierForStatus,
} from "@/lib/plan";
import { domainLabel, formatDate, hostnameOf, truncate } from "@/lib/utils";
import type { Profile } from "@/lib/types";

const proProfile: Pick<Profile, "subscription_status" | "subscription_tier"> = {
  subscription_status: "active",
  subscription_tier: "pro",
};
const freeProfile: Pick<Profile, "subscription_status" | "subscription_tier"> = {
  subscription_status: "free",
  subscription_tier: "free",
};

describe("slugify", () => {
  it("lowercases and hyphenates", () => {
    expect(slugify("Hello, World!")).toBe("hello-world");
  });

  it("strips accents", () => {
    expect(slugify("Café Society")).toBe("cafe-society");
  });

  it("collapses runs of separators and trims them", () => {
    expect(slugify("  --Machine   Learning--  ")).toBe("machine-learning");
  });

  it("drops apostrophes rather than turning them into hyphens", () => {
    expect(slugify("Builder's guide")).toBe("builders-guide");
  });

  it("returns an empty string when nothing survives", () => {
    expect(slugify("!!!")).toBe("");
  });

  it("caps slug length", () => {
    expect(slugify("a".repeat(200)).length).toBeLessThanOrEqual(60);
  });
});

describe("normalizeTag / normalizeTagList", () => {
  it("normalizes a tag to kebab-case", () => {
    expect(normalizeTag("Machine Learning")).toBe("machine-learning");
    expect(normalizeTag("#AI")).toBe("ai");
  });

  it("dedupes and caps the list at four tags", () => {
    const tags = normalizeTagList(["AI", "ai", "LLMs", "Research", "Extra", "More"]);
    expect(tags).toEqual(["ai", "llms", "research", "extra"]);
  });

  it("skips values that normalize to nothing", () => {
    expect(normalizeTagList(["!!!", "valid"])).toEqual(["valid"]);
  });
});

describe("safeSlug / slugToLabel", () => {
  it("falls back when the slug would be empty", () => {
    expect(safeSlug("!!!", "folder")).toBe("folder");
  });

  it("title-cases a slug for display", () => {
    expect(slugToLabel("machine-learning")).toBe("Machine Learning");
  });
});

describe("plan limits", () => {
  it("grants Pro only for an active pro subscription", () => {
    expect(isActiveSubscription(proProfile)).toBe(true);
    expect(isActiveSubscription({ subscription_status: "active", subscription_tier: "free" })).toBe(false);
    expect(isActiveSubscription(null)).toBe(false);
  });

  it("keeps Pro during a past_due grace period", () => {
    expect(tierForStatus("past_due")).toBe("pro");
    expect(tierForStatus("active")).toBe("pro");
    expect(tierForStatus("canceled")).toBe("free");
    expect(tierForStatus("free")).toBe("free");
  });

  it("selects the right limit set", () => {
    expect(limitsFor(freeProfile)).toBe(PLAN_LIMITS.free);
    expect(limitsFor(proProfile)).toBe(PLAN_LIMITS.pro);
  });

  it("caps a free sync at the remaining stored allowance", () => {
    expect(syncBudget({ limits: PLAN_LIMITS.free, storedCount: 0, authMode: "platform" })).toBe(100);
    expect(syncBudget({ limits: PLAN_LIMITS.free, storedCount: 60, authMode: "platform" })).toBe(40);
    expect(syncBudget({ limits: PLAN_LIMITS.free, storedCount: 100, authMode: "platform" })).toBe(0);
  });

  it("caps a platform Pro sync at 800 reads per run", () => {
    expect(syncBudget({ limits: PLAN_LIMITS.pro, storedCount: 0, authMode: "platform" })).toBe(800);
  });

  it("lets BYO connections exceed the platform per-sync cap", () => {
    expect(syncBudget({ limits: PLAN_LIMITS.pro, storedCount: 0, authMode: "byo" })).toBe(
      Number.MAX_SAFE_INTEGER,
    );
  });
});

describe("formatting helpers", () => {
  it("extracts a hostname without www", () => {
    expect(hostnameOf("https://www.github.com/a/b")).toBe("github.com");
    expect(hostnameOf("not a url")).toBeNull();
  });

  it("labels a domain from its registrable part", () => {
    expect(domainLabel("github.com")).toBe("Github");
    expect(domainLabel("news.ycombinator.com")).toBe("Ycombinator");
  });

  it("truncates on a word boundary", () => {
    expect(truncate("the quick brown fox jumps", 15)).toBe("the quick brown…");
    expect(truncate("short", 20)).toBe("short");
  });

  it("formats dates in UTC so server and client agree", () => {
    expect(formatDate("2026-12-05T23:30:00.000Z")).toBe("Dec 5, 2026");
    expect(formatDate(null)).toBe("—");
  });
});
