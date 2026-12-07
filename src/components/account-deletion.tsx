"use client";

import { Check, Copy, Mail, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { buildDeletionRequest, deletionRequestText } from "@/lib/deletion";

/**
 * Account deletion, as a request rather than a button that erases.
 *
 * Deletion touches every table and a storage prefix, so it is still a human
 * procedure (`DOCS/business/09-operating-a-policy.md` §4). What this component
 * removes is the guesswork: the user gets a prefilled message carrying their
 * account email and user id, so the request cannot arrive unattributable, and a
 * copy fallback for anyone without a desktop mail client.
 *
 * `requestedAt` and `contactEmail` come from the server page: the address is a
 * server-only variable, and a timestamp generated during render would otherwise
 * differ between server and client and break hydration.
 */
export function AccountDeletion({
  accountEmail,
  userId,
  contactEmail,
  appUrl,
  requestedAt,
}: {
  accountEmail: string;
  userId: string;
  contactEmail: string;
  appUrl?: string;
  requestedAt: string;
}) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);

  const request = buildDeletionRequest({ accountEmail, userId, contactEmail, appUrl, requestedAt });

  async function copyRequest() {
    try {
      await navigator.clipboard.writeText(deletionRequestText(request, contactEmail));
      setCopied(true);
      toast.push("Deletion request copied.", "success");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.push("Could not copy. Select the address above and copy it manually.", "error");
    }
  }

  return (
    <section className="rounded-xl border border-[var(--danger)]/30 bg-[var(--surface)] p-5">
      <div className="flex items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--danger)]/10 text-[var(--danger)]">
          <Trash2 className="h-3.5 w-3.5" aria-hidden />
        </span>
        <h2 className="text-[14px] font-semibold">Delete account</h2>
      </div>

      <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--muted)]">
        Deletion is handled by a person, not a button, because it has to remove your bookmarks,
        folders, tags, briefs, AI job history, archived media and the encrypted X tokens together.
        The request below opens your mail app with all of that already written, including your user
        id so there is no ambiguity about whose account it is.
      </p>

      <ul className="mt-3 space-y-1.5 text-[12px] leading-relaxed text-[var(--muted)]">
        <li>We confirm receipt, then delete within 30 days.</li>
        <li>X access is revoked at the same time, so nothing can sync afterwards.</li>
        <li>Cancel your Pro subscription first if it is active — deleting an account does not refund it.</li>
        <li>Export anything you want to keep: Markdown, JSON, or CSV from the vault.</li>
      </ul>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <a
          href={request.href}
          className="inline-flex h-9 select-none items-center gap-2 rounded-md border bg-[var(--surface)] px-3.5 text-sm font-medium transition-colors hover:bg-[var(--surface-alt)]"
        >
          <Mail className="h-4 w-4" aria-hidden />
          Email the deletion request
        </a>
        <Button type="button" variant="ghost" onClick={() => void copyRequest()}>
          {copied ? (
            <Check className="h-3.5 w-3.5" aria-hidden />
          ) : (
            <Copy className="h-3.5 w-3.5" aria-hidden />
          )}
          {copied ? "Copied" : "Copy request"}
        </Button>
      </div>

      <p className="mt-3 border-t pt-3 text-[11px] leading-relaxed text-[var(--muted)]">
        Requests go to{" "}
        <span className="font-mono text-[var(--foreground)]">{contactEmail}</span> from the address
        on your account. If your mail app does not open, copy the request and send it there yourself.
      </p>
    </section>
  );
}
