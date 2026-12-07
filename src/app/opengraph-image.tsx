import { OG_SIZE, renderOgImage } from "@/lib/og";

/**
 * The default card. Inherited by every route that does not define its own, which
 * is what makes /terms and /privacy shareable without three more files.
 */

export const alt = "MarkVault — your X bookmarks, finally usable";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function OpengraphImage() {
  return renderOgImage({
    eyebrow: "Private bookmark vault for X",
    lines: ["Your X bookmarks,", "finally usable."],
    sub: "AI triage · media that survives deletion · Markdown export",
    footerLeft: "Every X account. One vault.",
    footerRight: "Free plan · Pro $5/month",
  });
}
