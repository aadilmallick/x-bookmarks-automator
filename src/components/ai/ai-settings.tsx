"use client";

import { Sparkles } from "lucide-react";
import { useState } from "react";
import { useToast } from "@/components/ui/toast";
import { apiFetch, errorMessage } from "@/components/lib/client-api";

/**
 * The two AI preferences.
 *
 * Both are enforced on the server (the opt-out by every AI route and the chat
 * tool, the follow-up run by the sync route), so this component is honest about
 * what a toggle does rather than merely hiding buttons.
 */
export function AiSettings({
  email,
  aiEnabled,
  autoOrganizeAfterSync,
  isPro,
}: {
  email: string;
  aiEnabled: boolean;
  autoOrganizeAfterSync: boolean;
  isPro: boolean;
}) {
  const toast = useToast();
  const [enabled, setEnabled] = useState(aiEnabled);
  const [autoOrganize, setAutoOrganize] = useState(autoOrganizeAfterSync);
  const [saving, setSaving] = useState(false);

  async function save(patch: { aiEnabled?: boolean; autoOrganizeAfterSync?: boolean }) {
    setSaving(true);
    try {
      await apiFetch<{ profile: unknown }>("/api/profile", { method: "PATCH", body: patch });
      toast.push("Preference saved.", "success");
    } catch (error) {
      toast.push(errorMessage(error), "error");
      // Put the switch back where it was: the server is the truth.
      setEnabled(aiEnabled);
      setAutoOrganize(autoOrganizeAfterSync);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-xl border bg-[var(--surface)] p-5">
      <div className="flex items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]">
          <Sparkles className="h-3.5 w-3.5" aria-hidden />
        </span>
        <h2 className="text-[14px] font-semibold">AI features</h2>
      </div>
      <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--muted)]">
        Bookmark text is sent to a model only when you ask for something: chat, auto-sort,
        auto-tag or a reading brief. Emails, phone numbers, pasted API keys and signed URL
        parameters are stripped first, and job history is deleted after 30 days.
      </p>

      <div className="mt-4 space-y-3">
        <label className="flex items-start gap-2.5">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-[var(--brand)]"
            checked={enabled}
            disabled={saving}
            onChange={(event) => {
              const next = event.target.checked;
              setEnabled(next);
              void save({ aiEnabled: next });
            }}
          />
          <span className="text-[13px]">
            <span className="font-medium">Allow AI features</span>
            <span className="block text-[11.5px] leading-relaxed text-[var(--muted)]">
              Turning this off blocks chat, auto-sort, auto-tag and briefs on every device. Your
              vault stays exactly as it is.
            </span>
          </span>
        </label>

        <label className="flex items-start gap-2.5">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-[var(--brand)]"
            checked={autoOrganize && isPro && enabled}
            disabled={saving || !isPro || !enabled}
            onChange={(event) => {
              const next = event.target.checked;
              setAutoOrganize(next);
              void save({ autoOrganizeAfterSync: next });
            }}
          />
          <span className="text-[13px]">
            <span className="font-medium">Organize the Inbox after each sync</span>
            <span className="block text-[11.5px] leading-relaxed text-[var(--muted)]">
              {isPro
                ? "Starts an auto-sort of new bookmarks right after a sync inserts them. It spends AI credits without a click, so it is off unless you turn it on."
                : "Available on Pro. Organizing on a schedule spends credits with no click to approve it."}
            </span>
          </span>
        </label>
      </div>

      <p className="mt-4 border-t pt-3 text-[11px] text-[var(--muted)]">
        Signed in as {email || "your account"}
      </p>
    </section>
  );
}
