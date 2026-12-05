export type ViewKey = "all" | "inbox" | "links" | "unread" | "archived" | "matrix" | "briefs";

export interface SmartView {
  key: ViewKey;
  label: string;
  hint: string;
}

/** Ordered exactly as they appear in the left rail. */
export const SMART_VIEWS: SmartView[] = [
  { key: "inbox", label: "Inbox", hint: "Not filed yet" },
  { key: "unread", label: "Unread", hint: "None opened" },
  { key: "links", label: "Saved links", hint: "Posts with outbound links" },
  { key: "matrix", label: "Eisenhower", hint: "Sorted by urgency" },
  { key: "briefs", label: "Saved briefs", hint: "Generated Markdown" },
  { key: "archived", label: "Archived", hint: "Out of the way" },
  { key: "all", label: "Everything", hint: "All saved posts" },
];

export const VIEW_LABELS: Record<ViewKey, string> = SMART_VIEWS.reduce(
  (acc, view) => ({ ...acc, [view.key]: view.label }),
  {} as Record<ViewKey, string>,
);
