"use client";

import { RiCropLine } from "@remixicon/react";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type SyntheticEvent } from "react";
import type { Crop, Photo } from "@/lib/card";
import styles from "./CropDialog.module.css";

/** Longest side of the photo in the dialog, in px. */
const VIEW = 352;
/** Smallest crop square, in dialog px. */
const MIN = 48;

/** The crop square in dialog px. Mode is "move", or the dragged corner as x/y signs (1, 1 is bottom-right). */
type Box = { x: number; y: number; s: number };
type Size = { w: number; h: number };
type Mode = "move" | [number, number];

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);
const round = (n: number) => Math.round(n * 1e4) / 1e4;

/** Moves the square, or resizes it from a corner while the opposite corner stays put, always inside the photo. */
function moveBox(b: Box, mode: Mode, dx: number, dy: number, v: Size): Box {
  if (mode === "move") return { ...b, x: clamp(b.x + dx, 0, v.w - b.s), y: clamp(b.y + dy, 0, v.h - b.s) };
  const [sx, sy] = mode;
  const ax = sx > 0 ? b.x : b.x + b.s;
  const ay = sy > 0 ? b.y : b.y + b.s;
  const max = Math.min(sx > 0 ? v.w - ax : ax, sy > 0 ? v.h - ay : ay);
  const s = clamp(b.s + (sx * dx + sy * dy) / 2, Math.min(MIN, max), max);
  return { x: sx > 0 ? ax : ax - s, y: sy > 0 ? ay : ay - s, s };
}

const CORNERS: [number, number][] = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

type Props = {
  /** The photo to crop; null keeps the dialog closed. */
  photo: Photo | null;
  onApply: (crop: Crop) => void;
  onClose: () => void;
};

/** GitHub-style cropper: the whole photo with a square you drag to move and pull by a corner to zoom. */
export function CropDialog({ photo, onApply, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<Size | null>(null);
  const [box, setBox] = useState<Box>({ x: 0, y: 0, s: 0 });
  const drag = useRef<{ mode: Mode; px: number; py: number; box: Box } | null>(null);
  // a drag that ends outside the dialog fires a click on it, which mustn't close it
  const downOnBackdrop = useRef(false);

  const [shown, setShown] = useState(photo);
  if (photo !== shown) {
    setShown(photo);
    setView(null);
  }

  useEffect(() => {
    const dialog = ref.current!;
    if (photo && !dialog.open) dialog.showModal();
    if (!photo && dialog.open) dialog.close();
  }, [photo]);

  function onLoad(e: SyntheticEvent<HTMLImageElement>) {
    const { naturalWidth: nw, naturalHeight: nh } = e.currentTarget;
    const k = VIEW / Math.max(nw, nh);
    const v = { w: nw * k, h: nh * k };
    const c = photo?.crop;
    const s = c ? c.w * v.w : Math.min(v.w, v.h);
    setView(v);
    setBox(c ? { x: c.x * v.w, y: c.y * v.h, s } : { x: (v.w - s) / 2, y: (v.h - s) / 2, s });
  }

  /** Dragging the square moves it; dragging a corner handle (its data-x/y are the corner's signs) resizes it. */
  function onPointerDown(e: PointerEvent<HTMLElement>) {
    const { x, y } = (e.target as HTMLElement).dataset;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { mode: x && y ? [+x, +y] : "move", px: e.clientX, py: e.clientY, box };
  }
  function onPointerMove(e: PointerEvent) {
    const d = drag.current;
    if (d && view) setBox(moveBox(d.box, d.mode, e.clientX - d.px, e.clientY - d.py, view));
  }

  /** Arrows move the square (Shift for bigger steps); + and − zoom out and in. */
  function onKeyDown(e: KeyboardEvent) {
    if (!view) return;
    const step = e.shiftKey ? 20 : 4;
    const dir = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key];
    const grow = e.key === "+" || e.key === "=" ? step : e.key === "-" ? -step : 0;
    if (!dir && !grow) return;
    e.preventDefault();
    setBox((b) => (dir ? moveBox(b, "move", dir[0] * step, dir[1] * step, view) : moveBox(b, [1, 1], grow, grow, view)));
  }

  function apply() {
    if (view) onApply({ x: round(box.x / view.w), y: round(box.y / view.h), w: round(box.s / view.w), h: round(box.s / view.h) });
  }

  return (
    <dialog
      ref={ref}
      className="aui-modal"
      style={{ margin: "auto", padding: 0, border: 0 }}
      aria-labelledby="crop-title"
      // the drawer is a dialog too: keep Escape and clicks here from reaching it
      onCancel={(e) => (e.preventDefault(), e.stopPropagation(), onClose())}
      onPointerDown={(e) => (downOnBackdrop.current = e.target === e.currentTarget)}
      onClick={(e) => (e.stopPropagation(), e.target === e.currentTarget && downOnBackdrop.current && onClose())}
    >
      <div className="aui-modal__header" data-size="md">
        <span className="aui-modal__icon">
          <RiCropLine className="aui-icon" />
        </span>
        <div className="aui-modal__titles">
          <h2 id="crop-title" className="aui-modal__title label-md" style={{ margin: 0 }}>
            Crop your photo
          </h2>
          <p className="aui-modal__desc paragraph-sm" style={{ margin: 0 }}>
            Drag the square to pick what shows in the frame. Pull a corner to zoom.
          </p>
        </div>
      </div>

      <div className={`aui-modal__body ${styles.body}`}>
        {photo && (
          <div className={styles.stage} style={view ? { width: view.w, height: view.h } : { width: VIEW, height: VIEW, visibility: "hidden" }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- data URL photo */}
            <img src={photo.src} alt="" className={styles.image} draggable={false} onLoad={onLoad} />
            {view && (
              <div
                className={styles.box}
                style={{ left: box.x, top: box.y, width: box.s, height: box.s }}
                tabIndex={0}
                role="group"
                aria-label="Crop area. Arrow keys move it, plus and minus zoom."
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={() => (drag.current = null)}
                onPointerCancel={() => (drag.current = null)}
                onKeyDown={onKeyDown}
                autoFocus
              >
                {CORNERS.map(([sx, sy]) => (
                  <span key={`${sx}${sy}`} className={styles.handle} data-x={sx} data-y={sy} aria-hidden />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="aui-modal__footer">
        <div className="aui-modal__footer-actions">
          <button type="button" className="aui-btn" data-type="neutral" data-variant="stroke" data-size="sm" onClick={onClose}>
            <span className="aui-btn__text label-sm">Cancel</span>
          </button>
          <button type="button" className="aui-btn" data-type="primary" data-variant="filled" data-size="sm" onClick={apply} disabled={!view}>
            <span className="aui-btn__text label-sm">Apply</span>
          </button>
        </div>
      </div>
    </dialog>
  );
}
