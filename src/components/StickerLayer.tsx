"use client";

import { RiCloseLine } from "@remixicon/react";
import Image from "next/image";
import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { fromLayout, toLayout, type Layout, type PlacedSticker } from "@/lib/card";
import { STICKER_MAX, STICKER_MIN, STICKERS } from "@/lib/stickers";
import { gsap, reducedMotion, useGSAP } from "./motion";
import styles from "./StickerLayer.module.css";

type Props = {
  /** Saved in landscape units; shown and edited on the card's current layout. */
  stickers: PlacedSticker[];
  scale: number;
  layout: Layout;
  /** Omit to show the stickers read-only (shared card). */
  onChange?: (stickers: PlacedSticker[]) => void;
  selected?: string | null;
  onSelect?: (id: string | null) => void;
  /** Id of the sticker just added, which lands with a wobble. */
  dropped?: string | null;
};

/** Resize handle corners as [x, y] directions: -1 is left/top, 1 is right/bottom. */
const CORNERS = [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const;
const art = (name: string) => STICKERS.find((s) => s.name === name)!.src;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
/** Keeps at least half of a sticker on the card. */
const place = (x: number, y: number, size: number, { w, h }: Layout) => ({ x: Math.round(clamp(x, -size / 2, w - size / 2)), y: Math.round(clamp(y, -size / 2, h - size / 2)), size });

export function StickerLayer({ stickers, scale, layout, onChange, selected, onSelect, dropped }: Props) {
  const layerRef = useRef<HTMLDivElement>(null);
  // While dragging or resizing, the sticker follows this; it is saved on release.
  const [live, setLive] = useState<PlacedSticker | null>(null);
  const from = useRef<{ x: number; y: number; s: PlacedSticker } | null>(null);
  const editable = Boolean(onChange);

  useGSAP(
    () => {
      const img = dropped && layerRef.current?.querySelector(`[data-id="${dropped}"] img`);
      if (img && !reducedMotion()) gsap.from(img, { scale: 1.25, rotate: gsap.utils.random(-12, 12), duration: 0.5, ease: "elastic.out(1, 0.5)" });
    },
    { dependencies: [dropped], scope: layerRef },
  );

  const shown = stickers.map((s) => toLayout(s, layout));
  const save = (next: PlacedSticker) => onChange?.(stickers.map((s) => (s.id === next.id ? fromLayout(next, layout) : s)));
  const remove = (id: string) => {
    onChange?.(stickers.filter((s) => s.id !== id));
    onSelect?.(null);
  };

  /** Drag to move (sx/sy 0) or, from a corner handle, to resize with the opposite corner fixed. */
  const dragHandlers = (s: PlacedSticker, sx: -1 | 0 | 1 = 0, sy: -1 | 0 | 1 = 0) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (!editable || e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault(); // no native image drag or text selection
      (e.currentTarget.closest("[data-id]") as HTMLElement).focus();
      e.currentTarget.setPointerCapture(e.pointerId);
      from.current = { x: e.clientX, y: e.clientY, s };
      setLive(s);
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const f = from.current;
      if (!f) return;
      e.stopPropagation();
      const dx = (e.clientX - f.x) / scale;
      const dy = (e.clientY - f.y) / scale;
      if (!sx) return setLive({ ...f.s, ...place(f.s.x + dx, f.s.y + dy, f.s.size, layout) });
      const size = Math.round(clamp(f.s.size + (sx * dx + sy * dy) / 2, STICKER_MIN, STICKER_MAX));
      setLive({ ...f.s, size, x: sx < 0 ? f.s.x + f.s.size - size : f.s.x, y: sy < 0 ? f.s.y + f.s.size - size : f.s.y });
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      e.stopPropagation();
      if (from.current && live && (live.x !== from.current.s.x || live.y !== from.current.s.y || live.size !== from.current.s.size)) save(live);
      from.current = null;
      setLive(null);
    },
    onPointerCancel: () => {
      from.current = null;
      setLive(null);
    },
  });

  // Arrow keys nudge (Shift for bigger steps), Delete/Backspace removes, Escape deselects.
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>, s: PlacedSticker) {
    if (e.key === "Backspace" || e.key === "Delete") return e.preventDefault(), remove(s.id);
    if (e.key === "Escape") return e.currentTarget.blur();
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
            style={{ left: s.x, top: s.y, width: s.size, height: s.size }}
            data-selected={isSelected || undefined}
            {...(editable && {
              tabIndex: 0,
              role: "group",
              "aria-label": `${s.sticker} sticker. Arrow keys move it, Delete removes it.`,
              onFocus: () => onSelect?.(s.id),
              onBlur: (e) => !e.currentTarget.contains(e.relatedTarget) && onSelect?.(null),
              onKeyDown: (e) => onKeyDown(e, saved),
              onClick: (e) => e.stopPropagation(),
              ...dragHandlers(saved),
            })}
          >
            <Image src={art(s.sticker)} alt={editable ? "" : `${s.sticker} sticker`} width={240} height={240} loading="eager" draggable={false} />
            {isSelected && (
              <>
                {CORNERS.map(([sx, sy]) => (
                  <span key={`${sx}${sy}`} className={styles.handle} data-x={sx} data-y={sy} data-peel-ignore aria-hidden {...dragHandlers(saved, sx, sy)} />
                ))}
                <button
                  type="button"
                  className={`aui-cbtn ${styles.remove}`}
                  data-variant="stroke"
                  data-size="md"
                  data-full-radius
                  data-peel-ignore
                  style={{ scale: 1 / scale }}
                  aria-label={`Remove ${s.sticker} sticker`}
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
