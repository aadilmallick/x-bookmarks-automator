import { describe, expect, it } from "vitest";
import { MISSING_EMAIL, buildDeletionRequest, deletionRequestText } from "@/lib/deletion";

/**
 * The deletion request is the only route to erasure in the product, and it is
 * sent through the user's own mail client — so the address, the account handle,
 * and the encoding all have to be right the first time. These tests pin the parts
 * a support request would silently lose: a `mailto:` that breaks on a raw
 * newline, or a body with no user id, arrives as an unattributable email.
 */
const base = {
  accountEmail: "aadilmallickyt@gmail.com",
  userId: "4c1e2f70-8d6a-4c0f-9d3e-2f1a0b7c9e11",
  contactEmail: "amallick@wm.edu",
  appUrl: "https://x-bookmarks-automator.vercel.app",
  requestedAt: "2026-12-07T18:21:00.000Z",
};

describe("buildDeletionRequest", () => {
  it("addresses the support inbox and names the account in the subject", () => {
    const request = buildDeletionRequest(base);
    expect(request.href.startsWith(`mailto:${base.contactEmail}?`)).toBe(true);
    expect(request.subject).toBe(`Account deletion request — ${base.accountEmail}`);
  });

  it("carries the user id, so the runbook can find the account", () => {
    const request = buildDeletionRequest(base);
    expect(request.body).toContain(base.userId);
    expect(request.body).toContain(base.accountEmail);
    expect(request.body).toContain("2026-12-07");
  });

  it("percent-encodes the body: no raw newlines or query-breaking characters", () => {
    const request = buildDeletionRequest(base);
    expect(request.href).not.toContain("\n");
    expect(request.href).not.toContain(" ");

    const [, bodyParam = ""] = request.href.split("&body=");
    expect(decodeURIComponent(bodyParam)).toBe(request.body);
  });

  it("names the page it was prepared from, without doubling a trailing slash", () => {
    const request = buildDeletionRequest({ ...base, appUrl: `${base.appUrl}/` });
    expect(request.body).toContain(`${base.appUrl}/settings`);
    expect(request.body).not.toContain("//settings");
  });

  it("omits the origin line when no app URL is supplied", () => {
    const request = buildDeletionRequest({ ...base, appUrl: undefined });
    expect(request.body).not.toContain("Prepared at:");
  });

  it("still produces a usable request for an account without an address", () => {
    const request = buildDeletionRequest({ ...base, accountEmail: "   " });
    expect(request.subject).toContain(MISSING_EMAIL);
    expect(request.body).toContain(base.userId);
  });
});

describe("deletionRequestText", () => {
  it("renders a copyable message with the recipient and subject", () => {
    const request = buildDeletionRequest(base);
    const text = deletionRequestText(request, base.contactEmail);
    expect(text.startsWith(`To: ${base.contactEmail}\nSubject: ${request.subject}`)).toBe(true);
    expect(text).toContain(base.userId);
  });
});
