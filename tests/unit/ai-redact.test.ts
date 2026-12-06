import { describe, expect, it } from "vitest";
import { REDACTED, redactOptional, redactSensitive } from "@/lib/ai/redact";

describe("redactSensitive", () => {
  it("removes email addresses", () => {
    expect(redactSensitive("email me at ada.lovelace@example.co.uk about it")).toBe(
      `email me at ${REDACTED} about it`,
    );
  });

  it("removes phone numbers with punctuation and country codes", () => {
    expect(redactSensitive("call +1 (415) 555-0132 tomorrow")).toContain(REDACTED);
    expect(redactSensitive("call +1 (415) 555-0132 tomorrow")).not.toContain("555");
    expect(redactSensitive("ring 415.555.0132 now")).toContain(REDACTED);
  });

  it("removes pasted provider credentials", () => {
    expect(redactSensitive("use sk-abcdefghijklmnopqrstuvwx please")).toBe(
      `use ${REDACTED} please`,
    );
    expect(redactSensitive("token ghp_abcdefghijklmnopqrstuvwxyz0123")).toContain(REDACTED);
    expect(redactSensitive("AKIAIOSFODNN7EXAMPLE")).toBe(REDACTED);
  });

  it("removes JWTs", () => {
    const jwt =
      "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U";
    expect(redactSensitive(`bearer ${jwt}`)).toBe(`bearer ${REDACTED}`);
  });

  it("blanks secret-looking URL query parameters and keeps the rest of the link", () => {
    const redacted = redactSensitive("see https://example.com/a?token=abc123&page=2");
    expect(redacted).toContain("https://example.com/a?token=");
    expect(redacted).toContain(REDACTED);
    expect(redacted).toContain("page=2");
    expect(redacted).not.toContain("abc123");
  });

  it("keeps dates, versions, tweet ids and ordinary numbers", () => {
    const text = "shipped 2024-01-31 in v1.2.3, tweet 1712345678901234567, price $49";
    expect(redactSensitive(text)).toBe(text);
  });

  it("keeps handles and links", () => {
    const text = "via @naval https://nav.al/wealth";
    expect(redactSensitive(text)).toBe(text);
  });

  it("is idempotent", () => {
    const once = redactSensitive("mail a@b.com or call 415-555-0132");
    expect(redactSensitive(once)).toBe(once);
  });

  it("passes empty input through", () => {
    expect(redactSensitive("")).toBe("");
  });

  it("preserves null in the optional variant", () => {
    expect(redactOptional(null)).toBeNull();
    expect(redactOptional("a@b.com")).toBe(REDACTED);
  });
});
