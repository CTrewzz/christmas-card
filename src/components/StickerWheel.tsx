"use client";

import Image, { getImageProps } from "next/image";
import { useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { gsap, reducedMotion, useGSAP } from "./motion";
import styles from "./Controls.module.css";
import { useText } from "./TextProvider";

/** Place an item: at a screen point when dropped, or in its default place when just clicked.
 * tilt is how far the dragged item was leaning (degrees) when let go, so its landing can swing on from there. */
export type OnPick = (index: number, at: { x: number; y: number } | null, tilt?: number) => void;

type Props = {
  ref: RefObject<HTMLDivElement | null>;
  /** On-screen size of the item being dragged, as it will land on the card. */
  size: number;
  /** next/image width the item is drawn at on the card; the drag ghost loads that same file. */
  artWidth: number;
  items: { name: string; src: string }[];
  /** Indexes into items, one list per page. */
  pages: number[][];
  /** Which labels to use. */
  kind: "sticker" | "stamp";
  onPick: OnPick;
  /** Follows a drag: the pointer while dragging, then null on release. */
  onMove?: (at: { x: number; y: number } | null) => void;
};

// Wheel geometry (px): FigJam-style ring of slots around a centre button.
const R_OUTER = 142;
const R_INNER = 58;
const R_CENTRE = 50;
const SIZE = 300;
/** Slot image width. */
const SLOT = 52;
// GSAP folds the CSS translate/scale into an inline transform; hand them back so the slot hover scale works again
const clearProps = "transform,translate,rotate,scale";

/** Wind on a dragged item: it leans and tips back against its motion on a springy hinge, and flutters like paper the
 * faster it goes. Once the pointer stops the wind drops away, so the item swings past upright and wobbles to rest. */
function wind(el: HTMLElement) {
  let vx = 0, vy = 0; // pointer velocity, px/s
  let last: { x: number; y: number; t: number } | null = null;
  let t = 0, prev = performance.now(), frame = 0;
  // [angle, angular velocity] for the lean (in the screen's plane) and the 3D tips about each axis
  const lean = [0, 0], tipX = [0, 0], tipY = [0, 0];
  const spring = (s: number[], target: number, dt: number) => {
    s[1] += ((target - s[0]) * 170 - s[1] * 11) * dt; // stiff and lightly damped: a couple of small overshoots before resting
    s[0] += s[1] * dt;
  };
  const limit = (v: number, max: number) => Math.max(-max, Math.min(max, v));
  const tick = (now: number) => {
    const dt = Math.min(now - prev, 40) / 1000;
    prev = now;
    t += dt;
    if (!last || now - last.t > 50) {
      const fade = Math.exp(-dt * 25);
      vx *= fade;
      vy *= fade;
    }
    spring(lean, limit(-vx * 0.012, 16), dt); // the top trails behind
    spring(tipY, limit(vx * 0.02, 28), dt); // the leading edge is pushed back
    spring(tipX, limit(-vy * 0.02, 28), dt);
    const flutter = Math.min(Math.hypot(vx, vy) / 1000, 1) * (Math.sin(t * 23) * 5 + Math.sin(t * 41) * 2.5);
    el.style.transform = `perspective(500px) rotateX(${tipX[0] + flutter}deg) rotateY(${tipY[0]}deg) rotate(${lean[0]}deg)`;
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return {
    push(x: number, y: number, at: number) {
      // smoothed, so one jumpy event doesn't jerk it
      if (last && at > last.t) {
        vx += ((x - last.x) / ((at - last.t) / 1000) - vx) * 0.35;
        vy += ((y - last.y) / ((at - last.t) / 1000) - vy) * 0.35;
      }
      last = { x, y, t: at };
    },
    /** Stops the motion and returns the lean at that moment. */
    stop() {
      cancelAnimationFrame(frame);
      return lean[0];
    },
  };
}

/** An <img> for an optimized image at a next/image width; it starts loading at once, even before it's on the page. */
function load(src: string, width: number) {
  const { srcSet, src: fallback } = getImageProps({ src, alt: "", width, height: width }).props;
  return Object.assign(document.createElement("img"), { srcset: srcSet ?? "", src: fallback, alt: "" });
}

/** Starts loading a wheel's first page as its button is hovered or pressed, so the slots don't pop in empty. */
export const preloadWheel = (items: { src: string }[], pages: number[][]) => pages[0].forEach((i) => load(items[i].src, SLOT));

function sector(i: number, n: number) {
  const a0 = ((i - 0.5) / n) * 2 * Math.PI - Math.PI / 2;
  const a1 = ((i + 0.5) / n) * 2 * Math.PI - Math.PI / 2;
  const pt = (r: number, a: number) => `${SIZE / 2 + r * Math.cos(a)} ${SIZE / 2 + r * Math.sin(a)}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${pt(R_INNER, a0)} L${pt(R_OUTER, a0)} A${R_OUTER} ${R_OUTER} 0 ${large} 1 ${pt(R_OUTER, a1)} L${pt(R_INNER, a1)} A${R_INNER} ${R_INNER} 0 ${large} 0 ${pt(R_INNER, a0)}Z`;
}

/** Ring of stickers or stamps: click one to place it, or drag it onto the card. The centre button shows the next page. */
export function StickerWheel({ ref, size, artWidth, items, pages, kind, onPick, onMove }: Props) {
  const [page, setPage] = useState(0);
  const next = (page + 1) % pages.length;
  const labels = useText().wheel[kind];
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
    // the wind is for mouse and pen; a finger gets a plain drag and drop
    const windy = e.pointerType !== "touch" && !reducedMotion();
    // loading from the press, so it's there once the drag starts; the dropped item then reuses it
    const img = load(items[index].src, artWidth);
    let ghost: HTMLImageElement | null = null;
    let air: ReturnType<typeof wind> | null = null;
    const move = (ev: PointerEvent) => {
      if (!ghost && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 4) {
        ghost = img;
        ghost.className = styles.ghost;
        ghost.style.width = ghost.style.height = `${size}px`;
        document.body.append(ghost);
        if (windy) air = wind(ghost);
      }
      if (!ghost) return;
      ghost.style.translate = `${ev.clientX - size / 2}px ${ev.clientY - size / 2}px`;
      air?.push(ev.clientX, ev.clientY, ev.timeStamp);
      onMove?.({ x: ev.clientX, y: ev.clientY });
    };
    const up = (ev: PointerEvent) => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      const tilt = air?.stop();
      if (ghost) ghost.remove();
      onMove?.(null);
      onPick(index, ghost ? { x: ev.clientX, y: ev.clientY } : null, tilt);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  }

  const slots = pages[page];
  return (
    <div ref={ref} className={styles.wheel} role="group" aria-label={labels.group}>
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
            aria-label={labels.add(items[index].name)}
            onPointerDown={(e) => startDrag(e, index)}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onPick(index, null))}
          >
            <Image src={items[index].src} alt="" width={SLOT} height={SLOT} draggable={false} />
          </button>
        );
      })}
      <button type="button" className={styles.centre} style={{ width: R_CENTRE * 2, height: R_CENTRE * 2 }} aria-label={labels.more(next + 1, pages.length)} onClick={showNext}>
        {pages[next].slice(0, 4).map((index, i) => (
          <Image key={index} src={items[index].src} alt="" width={30} height={30} draggable={false} className={styles.peek} data-i={i} />
        ))}
      </button>
    </div>
  );
}
