import { OG_SIZE, renderOgImage } from "@/lib/og";

/** Pricing card: the price is the headline, because that is what gets shared. */

export const alt = "MarkVault pricing — free plan, Pro $5 per month";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function OpengraphImage() {
  return renderOgImage({
    eyebrow: "Pricing",
    lines: ["Free to start.", "$5 a month."],
    sub: "Unlimited accounts · AI triage · media archiving · export",
    footerLeft: "1 X account and 100 saves free",
    footerRight: "Cancel any time",
  });
}
