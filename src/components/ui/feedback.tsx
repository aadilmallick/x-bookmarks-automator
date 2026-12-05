"use client";

import { cn } from "@/lib/utils";

export function Checkbox({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type="checkbox"
      className={cn(
        "h-3.5 w-3.5 cursor-pointer rounded border-[var(--border)] accent-[var(--brand)]",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
        className,
      )}
      {...props}
    />
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      role="status"
      aria-label="Loading"
      className={cn(
        "inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--brand)]",
        className,
      )}
    />
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  body?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-16 text-center">
      {icon ? <div className="text-[var(--muted)]">{icon}</div> : null}
      <div>
        <p className="text-sm font-medium">{title}</p>
        {body ? (
          <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-[var(--muted)]">{body}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}
