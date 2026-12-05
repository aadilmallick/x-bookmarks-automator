"use client";

import type * as React from "react";
import { cn } from "@/lib/utils";

type BadgeTone = "neutral" | "brand" | "success" | "danger";

const TONES: Record<BadgeTone, string> = {
  neutral: "border bg-[var(--surface-alt)] text-[var(--muted)]",
  brand: "border-transparent bg-[var(--brand-soft)] text-[var(--brand)]",
  success: "border-transparent bg-[var(--success)]/10 text-[var(--success)]",
  danger: "border-transparent bg-[var(--danger)]/10 text-[var(--danger)]",
};

export function Badge({
  tone = "neutral",
  className,
  children,
  ...props
}: React.ComponentProps<"span"> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium leading-4",
        TONES[tone],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}

export function Dot({ color, className }: { color: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block h-2 w-2 shrink-0 rounded-full", className)}
      style={{ backgroundColor: color }}
    />
  );
}
