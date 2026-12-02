"use client";

import { RiClockwiseLine, RiCloseLine } from "@remixicon/react";
import Image from "next/image";
import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { fromLayout, toLayout, type Layout, type PlacedSticker } from "@/lib/card";
import { STICKER_ART, STICKER_MAX, STICKER_MIN, STICKERS } from "@/lib/stickers";
import { gsap, reducedMotion, useGSAP } from "./motion";
import styles from "./StickerLayer.module.css";
import { useText } from "./TextProvider";

type Props = {
  /** Saved in landscape units; shown and edited on the card's current layout. */
  stickers: PlacedSticker[];
  scale: number;
  layout: Layout;
  /** Omit to show the stickers read-only (shared card). */
  onChange?: (stickers: PlacedSticker[]) => void;
  selected?: string | null;
  onSelect?: (id: string | null) => void;
  /** The sticker just added, which lands with a wobble: from the lean it had when dragged in, else a random one. */
  dropped?: { id: string; tilt?: number } | null;
};

/** Resize handle corners as [x, y] directions: -1 is left/top, 1 is right/bottom. */
const CORNERS = [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const;
type Grip = readonly [-1 | 1, -1 | 1] | "rotate" | null;
const art = (name: string) => STICKERS.find((s) => s.name === name)!.src;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
/** Keeps at least half of a sticker on the card. */
const place = (x: number, y: number, size: number, { w, h }: Layout) => ({ x: Math.round(clamp(x, -size / 2, w - size / 2)), y: Math.round(clamp(y, -size / 2, h - size / 2)), size });
/** Whole degrees from -180 to 179. */
const turn = (deg: number) => Math.round((((deg % 360) + 540) % 360) - 180);
const DEG = 180 / Math.PI;

export function StickerLayer({ stickers, scale, layout, onChange, selected, onSelect, dropped }: Props) {
  const layerRef = useRef<HTMLDivElement>(null);
  // While dragging or resizing, the sticker follows this; it is saved on release.
  const [live, setLive] = useState<PlacedSticker | null>(null);
  const from = useRef<{ x: number; y: number; s: PlacedSticker; cx: number; cy: number } | null>(null);
  const editable = Boolean(onChange);
  const t = useText();

  useGSAP(
    () => {
      const img = dropped && layerRef.current?.querySelector(`[data-id="${dropped.id}"] img`);
      if (img && !reducedMotion()) gsap.from(img, { scale: 1.25, rotate: dropped.tilt ?? gsap.utils.random(-12, 12), duration: 0.5, ease: "elastic.out(1, 0.5)" });
    },
    { dependencies: [dropped], scope: layerRef },
  );

  const shown = stickers.map((s) => toLayout(s, layout));
  const save = (next: PlacedSticker) => onChange?.(stickers.map((s) => (s.id === next.id ? fromLayout(next, layout) : s)));
  const remove = (id: string) => {
    onChange?.(stickers.filter((s) => s.id !== id));
    onSelect?.(null);
  };

  /** Drag to move, from a corner handle to resize with the opposite corner fixed, or from the rotate handle to turn about the centre. */
  const dragHandlers = (s: PlacedSticker, grip: Grip = null) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (!editable || e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault(); // no native image drag or text selection
      const el = e.currentTarget.closest("[data-id]") as HTMLElement;
      el.focus();
      e.currentTarget.setPointerCapture(e.pointerId);
      const box = el.getBoundingClientRect(); // a rotated sticker's box still shares its centre
      from.current = { x: e.clientX, y: e.clientY, s, cx: box.left + box.width / 2, cy: box.top + box.height / 2 };
      setLive(s);
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const f = from.current;
      if (!f) return;
      e.stopPropagation();
      if (grip === "rotate") {
        const by = (Math.atan2(e.clientY - f.cy, e.clientX - f.cx) - Math.atan2(f.y - f.cy, f.x - f.cx)) * DEG;
        const deg = (f.s.rotation ?? 0) + by;
        // Shift snaps to 15° steps
        return setLive({ ...f.s, rotation: turn(e.shiftKey ? Math.round(deg / 15) * 15 : deg) });
      }
      const dx = (e.clientX - f.x) / scale;
      const dy = (e.clientY - f.y) / scale;
      if (!grip) return setLive({ ...f.s, ...place(f.s.x + dx, f.s.y + dy, f.s.size, layout) });
      const [sx, sy] = grip;
      // the pointer's movement in the sticker's own, unrotated frame
      const t = (f.s.rotation ?? 0) / DEG;
      const [cos, sin] = [Math.cos(t), Math.sin(t)];
      const size = Math.round(clamp(f.s.size + (sx * (dx * cos + dy * sin) + sy * (dy * cos - dx * sin)) / 2, STICKER_MIN, STICKER_MAX));
      // the centre moves half the growth toward the dragged corner, turned with the sticker, so the opposite corner stays put
      const [hx, hy] = [(sx * (size - f.s.size)) / 2, (sy * (size - f.s.size)) / 2];
      const shift = (f.s.size - size) / 2;
      setLive({ ...f.s, size, x: f.s.x + shift + hx * cos - hy * sin, y: f.s.y + shift + hx * sin + hy * cos });
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      e.stopPropagation();
      if (from.current && live && live !== from.current.s) save(live);
      from.current = null;
      setLive(null);
    },
    onPointerCancel: () => {
      from.current = null;
      setLive(null);
    },
  });

  // Arrow keys nudge (Shift for bigger steps), [ and ] rotate 15°, Delete/Backspace removes, Escape deselects.
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>, s: PlacedSticker) {
    if (e.key === "Backspace" || e.key === "Delete") return e.preventDefault(), remove(s.id);
    if (e.key === "Escape") return e.currentTarget.blur();
    if (e.key === "[" || e.key === "]") return e.preventDefault(), save({ ...s, rotation: turn((s.rotation ?? 0) + (e.key === "]" ? 15 : -15)) });
    const step = e.shiftKey ? 32 : 8;
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!move) return;
    e.preventDefault();
    save({ ...s, ...place(s.x + move[0], s.y + move[1], s.size, layout) });
  }

  return (
    <div ref={layerRef} className={styles.layer} style={{ "--z": scale } as CSSProperties} data-editable={editable || undefined}>
      {shown.map((saved) => {
        const s = live?.id === saved.id ? live : saved;
        const isSelected = editable && selected === s.id;
        return (
          <div
            key={s.id}
            data-id={s.id}
            className={styles.sticker}
            style={{ left: s.x, top: s.y, width: s.size, height: s.size, rotate: s.rotation ? `${s.rotation}deg` : undefined }}
            data-selected={isSelected || undefined}
            {...(editable && {
              tabIndex: 0,
              role: "group",
              "aria-label": t.stickerSelected(s.sticker),
              onFocus: () => onSelect?.(s.id),
              onBlur: (e) => !e.currentTarget.contains(e.relatedTarget) && onSelect?.(null),
              onKeyDown: (e) => onKeyDown(e, saved),
              onClick: (e) => e.stopPropagation(),
              ...dragHandlers(saved),
            })}
          >
            <Image src={art(s.sticker)} alt={editable ? "" : t.sticker(s.sticker)} width={STICKER_ART} height={STICKER_ART} loading="eager" draggable={false} />
            {isSelected && (
              <>
                {CORNERS.map(([sx, sy]) => (
                  <span key={`${sx}${sy}`} className={styles.handle} data-x={sx} data-y={sy} data-peel-ignore aria-hidden {...dragHandlers(saved, [sx, sy])} />
                ))}
                {/* keyboard users rotate with [ and ] on the sticker itself */}
                <span
                  className={`aui-cbtn ${styles.rotate}`}
                  data-variant="stroke"
                  data-size="md"
                  data-full-radius
                  data-peel-ignore
                  aria-hidden
                  style={{ scale: 1 / scale }}
                  {...dragHandlers(saved, "rotate")}
                >
                  <RiClockwiseLine className="aui-icon" />
                </span>
                <button
                  type="button"
                  className={`aui-cbtn ${styles.remove}`}
                  data-variant="stroke"
                  data-size="md"
                  data-full-radius
                  data-peel-ignore
                  style={{ scale: 1 / scale }}
                  aria-label={t.removeSticker(s.sticker)}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => (e.stopPropagation(), remove(s.id))}
                >
                  <RiCloseLine className="aui-icon" />
                </button>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
