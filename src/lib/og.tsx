/**
 * The social card renderer.
 *
 * `next/og` (Satori) turns a flexbox tree into a PNG at build time, so the image
 * is real pixels with no headless browser and no font download: shape and type
 * only. The palette is hard-coded from `globals.css` (Satori cannot read CSS
 * variables) and the design sticks to a dark gradient, one accent line and two
 * facts, which stays legible at the 300px wide thumbnail most feeds render.
 */

import { ImageResponse } from "next/og";

export const OG_SIZE = { width: 1200, height: 630 } as const;

const INK = "#eceef2";
const MUTED = "#9aa0ac";
const BRAND = "#8b8cf8";

export interface OgImageOptions {
  /** Small caps line above the headline. */
  eyebrow: string;
  /** Headline split into lines; the last one is drawn in the accent colour. */
  lines: string[];
  sub: string;
  footerLeft: string;
  footerRight: string;
}

export function renderOgImage({
  eyebrow,
  lines,
  sub,
  footerLeft,
  footerRight,
}: OgImageOptions): ImageResponse {
  const [first, ...rest] = lines;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px",
          background: "linear-gradient(135deg, #0b0c10 0%, #1c1f38 100%)",
          color: INK,
        }}
      >
        <div style={{ display: "flex", alignItems: "center" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 52,
              height: 52,
              borderRadius: 14,
              background: "#4f46e5",
            }}
          >
            <div
              style={{
                display: "flex",
                width: 22,
                height: 30,
                background: "#ffffff",
                borderRadius: "3px 3px 0 0",
              }}
            />
          </div>
          <div style={{ display: "flex", fontSize: 30, fontWeight: 600, marginLeft: 18 }}>
            MarkVault
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 17,
              color: MUTED,
              letterSpacing: 4,
              textTransform: "uppercase",
              marginLeft: 14,
            }}
          >
            for X
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 22, color: MUTED, letterSpacing: 3, textTransform: "uppercase" }}>
            {eyebrow}
          </div>
          <div style={{ display: "flex", fontSize: 78, fontWeight: 700, letterSpacing: -2.5, lineHeight: 1.08, marginTop: 22 }}>
            {first}
          </div>
          {rest.map((line, index) => (
            <div
              key={line}
              style={{
                display: "flex",
                fontSize: 78,
                fontWeight: 700,
                letterSpacing: -2.5,
                lineHeight: 1.08,
                color: index === rest.length - 1 ? BRAND : INK,
              }}
            >
              {line}
            </div>
          ))}
          <div style={{ display: "flex", fontSize: 28, color: MUTED, marginTop: 30 }}>{sub}</div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: 22,
            color: MUTED,
            borderTop: "1px solid #262a33",
            paddingTop: 26,
          }}
        >
          <div style={{ display: "flex" }}>{footerLeft}</div>
          <div style={{ display: "flex" }}>{footerRight}</div>
        </div>
      </div>
    ),
    { ...OG_SIZE },
  );
}
