"use client";

import Image from "next/image";
import { useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { STICKER_PAGES, STICKERS } from "@/lib/stickers";
import { gsap, reducedMotion, useGSAP } from "./motion";
import styles from "./Controls.module.css";

/** Place a sticker: at a screen point when dropped, or at the middle of the card when just clicked. */
export type OnSticker = (index: number, at: { x: number; y: number } | null) => void;

// Wheel geometry (px): FigJam-style ring of slots around a centre button.
const R_OUTER = 142;
const R_INNER = 58;
const R_CENTRE = 50;
const SIZE = 300;
// GSAP folds the CSS translate/scale into an inline transform; hand them back so the slot hover scale works again
const clearProps = "transform,translate,rotate,scale";

function sector(i: number, n: number) {
  const a0 = ((i - 0.5) / n) * 2 * Math.PI - Math.PI / 2;
  const a1 = ((i + 0.5) / n) * 2 * Math.PI - Math.PI / 2;
  const pt = (r: number, a: number) => `${SIZE / 2 + r * Math.cos(a)} ${SIZE / 2 + r * Math.sin(a)}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${pt(R_INNER, a0)} L${pt(R_OUTER, a0)} A${R_OUTER} ${R_OUTER} 0 ${large} 1 ${pt(R_OUTER, a1)} L${pt(R_INNER, a1)} A${R_INNER} ${R_INNER} 0 ${large} 0 ${pt(R_INNER, a0)}Z`;
}

/** Ring of stickers: click one to drop it in the middle of the card, or drag it onto the card. The centre button shows the next page. */
export function StickerWheel({ ref, size, onSticker }: { ref: RefObject<HTMLDivElement | null>; size: number; onSticker: OnSticker }) {
  const [page, setPage] = useState(0);
  const next = (page + 1) % STICKER_PAGES.length;
  const slotSel = `.${styles.slot}`;

  // Grows out of the toolbar button on open
  useGSAP(() => {
    if (!reducedMotion()) gsap.from(ref.current, { scale: 0.6, opacity: 0, duration: 0.25, ease: "back.out(1.6)", clearProps });
  }, { scope: ref });

  // Each page of slots arrives clockwise, on open and after the centre button changes page
  useGSAP(() => {
    if (!reducedMotion()) gsap.from(slotSel, { scale: 0, rotate: -30, duration: 0.3, ease: "back.out(2)", stagger: 0.03, clearProps });
  }, { dependencies: [page], scope: ref });

  const { contextSafe } = useGSAP({ scope: ref });
  const showNext = contextSafe(() => {
    if (reducedMotion()) return setPage(next);
    gsap.to(slotSel, { scale: 0, rotate: 30, duration: 0.15, ease: "power2.in", stagger: 0.02, overwrite: true, onComplete: () => setPage(next) });
  });

  /** A click drops the sticker in the middle; dragging shows a ghost at the placed size and drops it under the pointer. */
  function startDrag(e: ReactPointerEvent<HTMLButtonElement>, index: number) {
    if (e.button !== 0) return;
    e.preventDefault();
    const start = { x: e.clientX, y: e.clientY };
    let ghost: HTMLImageElement | null = null;
    const move = (ev: PointerEvent) => {
      if (!ghost && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 4) {
        ghost = Object.assign(document.createElement("img"), { src: STICKERS[index].src, alt: "" });
        ghost.className = styles.ghost;
        ghost.style.width = ghost.style.height = `${size}px`;
        document.body.append(ghost);
      }
      if (ghost) ghost.style.translate = `${ev.clientX - size / 2}px ${ev.clientY - size / 2}px`;
    };
    const up = (ev: PointerEvent) => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      if (ghost) ghost.remove();
      onSticker(index, ghost ? { x: ev.clientX, y: ev.clientY } : null);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  }

  const slots = STICKER_PAGES[page];
  return (
    <div ref={ref} className={styles.wheel} role="group" aria-label="Stickers">
      <svg className={styles.wheelBg} width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden>
        {slots.map((_, i) => (
          <path key={i} d={sector(i, slots.length)} />
        ))}
      </svg>
      {slots.map((index, i) => {
        const a = (i / slots.length) * 2 * Math.PI - Math.PI / 2;
        const r = (R_INNER + R_OUTER) / 2;
        return (
          <button
            key={index}
            type="button"
            className={styles.slot}
            style={{ left: SIZE / 2 + r * Math.cos(a), top: SIZE / 2 + r * Math.sin(a) }}
            aria-label={`Add ${STICKERS[index].name} sticker`}
            onPointerDown={(e) => startDrag(e, index)}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSticker(index, null))}
          >
            <Image src={STICKERS[index].src} alt="" width={52} height={52} draggable={false} />
          </button>
        );
      })}
      <button type="button" className={styles.centre} style={{ width: R_CENTRE * 2, height: R_CENTRE * 2 }} aria-label={`Show more stickers (page ${next + 1} of ${STICKER_PAGES.length})`} onClick={showNext}>
        {STICKER_PAGES[next].slice(0, 4).map((index, i) => (
          <Image key={index} src={STICKERS[index].src} alt="" width={30} height={30} draggable={false} className={styles.peek} data-i={i} />
        ))}
      </button>
    </div>
  );
}
