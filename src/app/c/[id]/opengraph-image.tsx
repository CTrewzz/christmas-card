import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { CARD_H, CARD_W } from "@/lib/card";
import { stampSrc } from "@/lib/stamps";
import { loadCard } from "@/lib/store";

// The link preview chat apps show: the card's front with its title and signature. The wish and photos stay
// out of it, so they aren't on show in a group chat and opening the card is still the reveal.
export const alt = "A Christmas card";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** A file from public/ (by its URL path) as a data URL. */
const dataUrl = async (file: string, type: string) =>
  `data:${type};base64,${(await readFile(path.join(process.cwd(), "public", file))).toString("base64")}`;
const cover = await dataUrl("/card/cover.svg", "image/svg+xml");

/** Indie Flower (the card's handwriting) as TTF, cut down to the characters drawn. Null falls back to the default font. */
async function handFont(text: string): Promise<ArrayBuffer | null> {
  try {
    // with no browser user agent, Google Fonts serves TTF, which the image renderer needs (it can't read WOFF2)
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=Indie+Flower&text=${encodeURIComponent(text)}`)).text();
    const src = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/)?.[1];
    return src ? await (await fetch(src)).arrayBuffer() : null;
  } catch {
    return null;
  }
}

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const card = await loadCard((await params).id);
  const title = card?.title ?? "A Christmas card";
  const signature = card ? `Love, ${card.name}` : "";
  const font = await handFont(title + signature);
  const stampFile = card?.stamp && stampSrc(card.stamp);
  const stamp = stampFile ? await dataUrl(stampFile, "image/png") : null;

  // the card at its own size, scaled to sit in the image with a margin
  const s = 560 / CARD_H;
  const u = (n: number) => n * s;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#f7f7f7" }}>
        <div style={{ position: "relative", display: "flex", width: u(CARD_W), height: u(CARD_H) }}>
          {/* the SVG carries its shadow past the card, like .bg in Card.module.css */}
          <img src={cover} alt="" style={{ position: "absolute", left: u(-6), top: u(-2), width: u(CARD_W + 12), height: u(CARD_H + 12) }} />
          {stamp && <img src={stamp} alt="" style={{ position: "absolute", right: u(73), top: u(73.5), width: u(122), height: u(122) }} />}
          <div style={{ position: "absolute", left: u(80), top: u(80), width: u(CARD_W - 297), display: "flex", color: "#fff", fontFamily: "Hand", fontSize: u(64), lineHeight: 1.4 }}>
            {title}
          </div>
          <div style={{ position: "absolute", left: u(80), bottom: u(80), display: "flex", color: "#fff", fontFamily: "Hand", fontSize: u(50), lineHeight: 1.46 }}>
            {signature}
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: font ? [{ name: "Hand", data: font, weight: 400, style: "normal" }] : undefined },
  );
}
