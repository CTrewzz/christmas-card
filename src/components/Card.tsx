"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { CARD_H, CARD_W, LANDSCAPE, PORTRAIT, type CardData, type CardSide, type Layout } from "@/lib/card";
import styles from "./Card.module.css";
import { PEEL_PAD, usePeel } from "./peel/usePeel";

/** Photo slots on the back of the card (Figma "Content Revealed"), as top-left corners in card units: 3 × 2, or 2 × 3 in portrait. */
const slots = (portrait: boolean) =>
  Array.from({ length: 6 }, (_, i) => (portrait ? { left: 102 + 337 * (i % 2), top: 135 + 337 * Math.floor(i / 2) } : { left: 135 + 337 * (i % 3), top: 123 + 294 * Math.floor(i / 3) }));

/** Scale and layout that fit the card in the window, whichever way round shows it bigger. Scale is 0 until measured.
 * Landscape keeps the Figma frame's margins (1440 × 800 around a 1177 × 773 card); portrait leaves room above and
 * below for the side switch and the toolbar, so they don't sit on the message. */
export function useFitScale() {
  const [fit, setFit] = useState({ scale: 0, layout: LANDSCAPE });
  useEffect(() => {
    const measure = () => {
      const land = Math.min((innerWidth - 32) / CARD_W, (innerHeight - 26) / CARD_H, 1.25);
      const port = Math.min((innerWidth - 32) / CARD_H, (innerHeight - 180) / CARD_W, 1.25);
      setFit(port > land ? { scale: port, layout: PORTRAIT } : { scale: land, layout: LANDSCAPE });
    };
    measure();
    addEventListener("resize", measure);
    return () => removeEventListener("resize", measure);
  }, []);
  return fit;
}

type Props = {
  card: CardData;
  /** Peeled open to the photos. */
  open: boolean;
  /** Called when a drag peels the card open or lets it spring shut. */
  onOpenChange?: (open: boolean) => void;
  /** False stops the card from being peeled by dragging (a shared card with no photos). */
  peelable?: boolean;
  scale: number;
  layout: Layout;
  stageRef?: RefObject<HTMLDivElement | null>;
  onPointerDownCapture?: () => void;
  /** A click on the card that wasn't the end of a peel drag. */
  onClick?: () => void;
  /** Anything else drawn on the front that should be in the peel, such as the selected sticker. */
  snapshotKey?: unknown;
  /** Sticker layer for each side: the front's peels away with the message, the back's stays on the photos. */
  stickers?: (side: CardSide) => ReactNode;
};

/** The scalloped card: message on the front, which peels away (WebGL page curl) to show up to six photos. */
export function Card({ card, open, onOpenChange, peelable = true, scale, layout, stageRef: outerStageRef, onPointerDownCapture, onClick, snapshotKey, stickers }: Props) {
  const ownStageRef = useRef<HTMLDivElement>(null);
  const stageRef = outerStageRef ?? ownStageRef;
  const frontRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // The snapshot key changes only when the front's content does (an inline array would change every render).
  const [contentKey, setContentKey] = useState<unknown[]>([card, snapshotKey]);
  if (contentKey[0] !== card || contentKey[1] !== snapshotKey) setContentKey([card, snapshotKey]);
  const peel = usePeel({ open, onOpenChange, enabled: peelable, scale, size: layout, stageRef, frontRef, canvasRef, contentKey });

  const portrait = layout === PORTRAIT;
  const bg = portrait ? "/card/card-portrait.svg" : "/card/card.svg";
  const box = { width: layout.w, height: layout.h };
  return (
    <main className={styles.viewport}>
      <div className={styles.frame} style={{ width: layout.w * scale, height: layout.h * scale, visibility: scale ? undefined : "hidden" }}>
        <div
          ref={stageRef}
          className={styles.stage}
          style={{ scale, ...box }}
          onPointerDownCapture={onPointerDownCapture}
          onClick={() => !peel.consumeClick() && onClick?.()}
          {...peel.handlers}
        >
          <div className={styles.back} data-hidden={peel.phase === "closed" || undefined} aria-hidden={!open}>
            {/* eslint-disable-next-line @next/next/no-img-element -- static SVG with Figma's shadows, drawn at its own size */}
            <img src={bg} alt="" className={styles.bg} draggable={false} />
            <ul className={styles.slots} aria-label="Photos">
            {slots(portrait).map((pos, i) => {
              const src = card.images[i];
              return (
                <li key={i} className={styles.slot} style={pos} data-filled={src ? "" : undefined}>
                  {src && (
                    // eslint-disable-next-line @next/next/no-img-element -- data URL photo
                    <img src={src} alt={`Photo ${i + 1} of ${card.images.length}`} className={styles.photo} draggable={false} />
                  )}
                </li>
              );
            })}
            </ul>
            {stickers?.("back")}
          </div>

          {/* the front, with padding so its snapshot includes the scalloped shadow and stickers over the edge */}
          <div ref={frontRef} className={styles.front} style={{ "--pad": `${PEEL_PAD}px` } as CSSProperties} data-hidden={peel.phase !== "closed" || undefined} aria-hidden={open}>
            <div className={styles.sheet} style={box}>
              {/* eslint-disable-next-line @next/next/no-img-element -- static SVG with Figma's shadows, drawn at its own size */}
              <img src={bg} alt="" className={styles.bg} draggable={false} />
              <div className={styles.message}>
                <h1 className={styles.title}>{card.title || "Title"}</h1>
                <p className={styles.wish}>{card.wish || "Your Wish"}</p>
              </div>
              <p className={styles.signature}>Love, {card.name || "Name"}</p>
              {/* Figma Empty Card: a hand-drawn arrow at the top-right corner, where the paper peels from */}
              {peelable && (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element -- small static SVG */}
                  <img src="/card/peel-arrow.svg" alt="" className={styles.hintArrow} draggable={false} />
                  <p className={styles.hintText}>
                    Peel
                    <br />
                    to open
                  </p>
                </>
              )}
              {stickers?.("front")}
            </div>
          </div>
        </div>
      </div>
      <canvas ref={canvasRef} className={styles.curl} data-hidden={peel.phase !== "peeling" || undefined} aria-hidden />
    </main>
  );
}
