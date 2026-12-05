"use client";

import { cn } from "@/lib/utils";

/**
 * Avatar rendered as a CSS background image.
 *
 * Using a background instead of <img> keeps arbitrary X CDN hosts working
 * without adding every domain to next.config, and gives a clean initials
 * fallback when the CDN image is gone (which happens often for old accounts).
 */
export function Avatar({
  src,
  name,
  size = 24,
  className,
}: {
  src: string | null | undefined;
  name: string;
  size?: number;
  className?: string;
}) {
  const initials = name.replace(/^@/, "").slice(0, 2).toUpperCase() || "?";

  return (
    <span
      role="img"
      aria-label={name}
      style={{
        width: size,
        height: size,
        ...(src ? { backgroundImage: `url("${src.replace(/"/g, "%22")}")` } : {}),
      }}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full border bg-[var(--surface-alt)] bg-cover bg-center text-[10px] font-semibold text-[var(--muted)]",
        className,
      )}
    >
      {src ? null : initials}
    </span>
  );
}
