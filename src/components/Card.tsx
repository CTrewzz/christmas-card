"use client";

import { RiCloseLine, RiErrorWarningFill, RiImageAddLine, RiLoader2Fill } from "@remixicon/react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ElementType, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { CARD_H, CARD_W, IMAGE_TYPES, LANDSCAPE, LIMITS, PORTRAIT, type CardData, type CardSide, type Layout, type Photo, type TextField } from "@/lib/card";
import Image from "next/image";
import { STAMP_ART, stampSrc } from "@/lib/stamps";
import styles from "./Card.module.css";
import { PEEL_PAD, usePeel } from "./peel/usePeel";
import { useText } from "./TextProvider";

/** Rows of frames for each count: up to 3 a row in landscape, 2 in portrait; a shorter row is centred. */
const ROWS: Record<number, { landscape: number[]; portrait: number[] }> = {
  1: { landscape: [1], portrait: [1] },
  2: { landscape: [2], portrait: [1, 1] },
  3: { landscape: [3], portrait: [1, 1, 1] },
  4: { landscape: [2, 2], portrait: [2, 2] },
  5: { landscape: [3, 2], portrait: [2, 1, 2] },
  6: { landscape: [3, 3], portrait: [2, 2, 2] },
};
const PANEL = { inset: 36, long: 1105, short: 701 };

/** A small tilt per frame, in degrees, like prints laid on the card; alternating so neighbours lean apart. */
const TILTS = [-3, 2.5, -2, 3, -2.5, 2];

/** The photo frames on the back for a given count, as top-left corners and sizes in card units. Fewer frames are bigger (up to 560).
 * Gaps are at least 47 and at most 67, and the block is centred in the panel; six frames are 280 each, 3 × 2 (or 2 × 3 in portrait). */
export function frameLayout(count: number, portrait: boolean) {
  const rows = ROWS[count][portrait ? "portrait" : "landscape"];
  const [w, h] = portrait ? [PANEL.short, PANEL.long] : [PANEL.long, PANEL.short];
  const cols = Math.max(...rows);
  const size = Math.min((w - (cols + 1) * 47) / cols, (h - (rows.length + 1) * 47) / rows.length, 560);
  const gapX = Math.min((w - cols * size) / (cols + 1), 67);
  const gapY = Math.min((h - rows.length * size) / (rows.length + 1), 67);
  let top = PANEL.inset + (h - rows.length * size - (rows.length - 1) * gapY) / 2;
  return rows.flatMap((n) => {
    const left = PANEL.inset + (w - n * size - (n - 1) * gapX) / 2;
    const row = Array.from({ length: n }, (_, i) => ({ left: left + i * (size + gapX), top, size }));
    top += size + gapY;
    return row;
  });
}

/** A photo filling a square box (its className sets size and place), showing the photo's crop or else its middle square. */
export function PhotoView({ photo, alt, className }: { photo: Photo; alt: string; className?: string }) {
  const c = photo.crop;
  const style: CSSProperties = c
    ? { width: `${100 / c.w}%`, height: `${100 / c.h}%`, left: `${(-c.x / c.w) * 100}%`, top: `${(-c.y / c.h) * 100}%` }
    : { inset: 0, width: "100%", height: "100%", objectFit: "cover" };
  return (
    <span className={className} style={{ overflow: "hidden" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- data URL photo */}
      <img src={photo.src} alt={alt} draggable={false} style={{ position: "absolute", maxWidth: "none", ...style }} />
    </span>
  );
}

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
  /** A click on the card that wasn't the end of a peel drag. */
  onClick?: () => void;
  /** Anything else drawn on the front that should be in the peel, such as the selected sticker. */
  snapshotKey?: unknown;
  /** Sticker layer for each side: the front's peels away with the message, the back's stays on the photos. */
  stickers?: (side: CardSide) => ReactNode;
  /** Editing only: outline the stamp's spot. "near" lights it up while a dragged stamp is close enough to snap in. */
  stampSlot?: "idle" | "near";
  /** Editing only: the placed stamp can be selected and removed (not moved, resized or turned). */
  onRemoveStamp?: () => void;
  /** Editing only: the title, wish and name are typed straight onto the card. */
  onEdit?: (field: TextField, value: string) => void;
  /** Editing only: empty photo frames pick a photo; uploads[i] shows one being read or one that failed. */
  onAddPhoto?: (i: number, file: File) => void;
  /** Editing only: with no layout picked yet, the photo side offers the six to choose from. */
  onPickLayout?: (frames: number) => void;
  /** Editing only: a filled photo frame has a remove button. */
  onRemovePhoto?: (i: number) => void;
  uploads?: Record<number, "progress" | "error">;
};

/** Card text typed in place. Uncontrolled, so React never rewrites the text under the caret; it only syncs edits made
 * elsewhere (the drawer, Start Over). The placeholder is CSS, shown while it's empty and not focused. */
function Editable({ as: Tag, value, placeholder, max, multiline, onChange, className }: { as: ElementType; value: string; placeholder: string; max: number; multiline?: boolean; onChange: (v: string) => void; className: string }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    // not innerText: it reads "" while the message side is hidden behind the photos
    if (document.activeElement !== el && el.textContent !== value) el.textContent = value;
  }, [value]);
  return (
    <Tag
      ref={ref}
      className={`${className} ${styles.editable}`}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-label={placeholder}
      aria-multiline={multiline}
      data-placeholder={placeholder}
      spellCheck={false}
      onKeyDown={(e: KeyboardEvent<HTMLElement>) => {
        if (e.key === "Enter" && !multiline) e.preventDefault();
        if (e.key === "Escape") e.currentTarget.blur();
      }}
      onInput={(e: FormEvent<HTMLElement>) => {
        const el = e.currentTarget;
        let text = el.innerText;
        // a field cleared by deleting leaves a stray <br>, which would keep :empty (the placeholder) from matching
        if (!text.replace(/\n/g, "")) text = "";
        if (text.length > max) text = text.slice(0, max);
        if (text !== el.innerText) {
          el.textContent = text;
          getSelection()?.selectAllChildren(el);
          getSelection()?.collapseToEnd();
        }
        onChange(text);
      }}
    />
  );
}

/** The scalloped card: message on the front, which peels away (WebGL page curl) to show up to six photos. */
export function Card({ card, open, onOpenChange, peelable = true, scale, layout, stageRef: outerStageRef, onClick, snapshotKey, stickers, stampSlot, onRemoveStamp, onEdit, onAddPhoto, onPickLayout, onRemovePhoto, uploads = {} }: Props) {
  const ownStageRef = useRef<HTMLDivElement>(null);
  const stageRef = outerStageRef ?? ownStageRef;
  const frontRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // What has focus on the front changes how it looks (an empty field's placeholder shows only while it's not being typed in),
  // so moving focus there retakes the snapshot too.
  const [focused, setFocused] = useState<EventTarget | null>(null);
  // The snapshot key changes only when the front's content does (an inline array would change every render).
  const [contentKey, setContentKey] = useState<unknown[]>([card, snapshotKey, focused]);
  if (contentKey[0] !== card || contentKey[1] !== snapshotKey || contentKey[2] !== focused) setContentKey([card, snapshotKey, focused]);
  const peel = usePeel({ open, onOpenChange, enabled: peelable, scale, size: layout, stageRef, frontRef, canvasRef, contentKey });
  const t = useText();

  const portrait = layout === PORTRAIT;
  // Figma "Cover": the striped paper behind the message
  const cover = portrait ? "/card/cover-portrait.svg" : "/card/cover.svg";
  // the same stripes without the red message panel: the back of the paper, and behind the photos' green panel
  const coverBack = portrait ? "/card/cover-back-portrait.svg" : "/card/cover-back.svg";
  const box = { width: layout.w, height: layout.h };
  return (
    <main className={styles.viewport}>
      <div className={styles.frame} style={{ width: layout.w * scale, height: layout.h * scale, visibility: scale ? undefined : "hidden" }}>
        <div
          ref={stageRef}
          className={styles.stage}
          style={{ scale, ...box }}
          onClick={() => !peel.consumeClick() && onClick?.()}
          {...peel.handlers}
        >
          <div className={styles.back} data-hidden={peel.phase === "closed" || undefined} aria-hidden={!open}>
            {/* eslint-disable-next-line @next/next/no-img-element -- static SVG with Figma's shadows, drawn at its own size */}
            <img src={coverBack} alt="" className={styles.bg} draggable={false} />
            <div className={styles.panel} />
            <ul className={styles.slots} aria-label={t.photos}>
            {(card.frames ? frameLayout(card.frames, portrait) : []).map(({ left, top, size }, i) => {
              const photo = card.images[i];
              return (
                <li
                  key={i}
                  className={styles.slot}
                  // scaled and tilted about its centre, so the 232px box sits where the layout put the frame
                  style={{ left: left + (size - 232) / 2, top: top + (size - 232) / 2, scale: size / 232, rotate: `${TILTS[i]}deg`, "--frame": size / 232 } as CSSProperties} data-filled={photo ? "" : undefined}>
                  {photo && <PhotoView photo={photo} alt={t.photo(i + 1)} className={styles.photo} />}
                  {photo && onRemovePhoto && (
                    <button
                      type="button"
                      className={`aui-cbtn ${styles.photoRemove}`}
                      data-variant="stroke"
                      data-size="md"
                      data-full-radius
                      style={{ scale: 280 / (size * scale) }} // the same on screen whatever the frame's size
                      aria-label={t.removePhoto(t.photo(i + 1))}
                      title={t.remove}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => (e.stopPropagation(), onRemovePhoto(i))}
                    >
                      <RiCloseLine className="aui-icon" />
                    </button>
                  )}
                  {!photo && onAddPhoto && (
                    <label className={styles.addPhoto} data-state={uploads[i]}>
                      <input
                        type="file"
                        className="aui-sr"
                        accept={IMAGE_TYPES.join(",")}
                        aria-label={t.addPhoto(t.photo(i + 1))}
                        disabled={uploads[i] === "progress"}
                        onChange={(e) => (e.target.files?.[0] && onAddPhoto(i, e.target.files[0]), (e.target.value = ""))}
                      />
                      {uploads[i] === "progress" ? <RiLoader2Fill className={styles.spin} /> : uploads[i] === "error" ? <RiErrorWarningFill /> : <RiImageAddLine />}
                      {uploads[i] !== "progress" && <span>{uploads[i] === "error" ? t.failed : t.uploadPhoto}</span>}
                    </label>
                  )}
                </li>
              );
            })}
            </ul>
            {!card.frames && onPickLayout && (
              // a dotted area in the panel with a mini card per frame count; kept from starting a peel or a click on the card
              <div className={styles.layoutPick} data-portrait={portrait || undefined} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
                <p className={`${styles.layoutPickTitle} title-h4`}>{t.chooseLayout}</p>
                <div className={styles.layoutOptions}>
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <button key={n} type="button" className={`${styles.layoutOption} label-sm`} onClick={() => onPickLayout(n)}>
                      <svg viewBox={portrait ? "36 36 701 1105" : "36 36 1105 701"} aria-hidden>
                        {frameLayout(n, portrait).map((f, j) => (
                          <rect key={j} x={f.left} y={f.top} width={f.size} height={f.size} rx={f.size * 0.1} />
                        ))}
                      </svg>
                      {t.frameCount(n)}
                    </button>
                  ))}
                </div>
                <p className={`${styles.layoutPickHint} paragraph-md`}>{t.chooseLayoutHint}</p>
              </div>
            )}
            {stickers?.("back")}
          </div>

          {/* the front, with padding so its snapshot includes the scalloped shadow and stickers over the edge */}
          <div ref={frontRef} className={styles.front} style={{ "--pad": `${PEEL_PAD}px` } as CSSProperties} data-hidden={peel.phase !== "closed" || undefined} inert={peel.phase !== "closed"} aria-hidden={open}>
            <div className={styles.sheet} style={box} onFocus={(e) => setFocused(e.target)} onBlur={() => setFocused(null)}>
              {/* eslint-disable-next-line @next/next/no-img-element -- static SVG with Figma's shadows, drawn at its own size */}
              <img src={cover} alt="" className={styles.bg} draggable={false} />
              {/* never shown here: the peel paints it on the back of the paper as it curls */}
              {/* eslint-disable-next-line @next/next/no-img-element -- static SVG drawn into the peel's canvas */}
              <img src={coverBack} alt="" hidden data-peel-back data-peel-ignore />
              {card.stamp &&
                (onRemoveStamp ? (
                  // selected while focused: a click focuses it, and only the remove button (or Delete) does anything
                  <div
                    className={`${styles.stamp} ${styles.stampEdit}`}
                    style={{ "--z": scale } as CSSProperties}
                    tabIndex={0}
                    role="group"
                    aria-label={t.stampSelected(card.stamp)}
                    data-stamp
                    onPointerDown={(e) => (e.stopPropagation(), e.preventDefault(), e.currentTarget.focus())}
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                      if (e.key === "Backspace" || e.key === "Delete") {
                        e.preventDefault();
                        onRemoveStamp();
                      }
                      if (e.key === "Escape") e.currentTarget.blur();
                    }}
                  >
                    <Image src={stampSrc(card.stamp)!} alt="" width={STAMP_ART} height={STAMP_ART} loading="eager" draggable={false} />
                    <button
                      type="button"
                      className={`aui-cbtn ${styles.stampRemove}`}
                      data-variant="stroke"
                      data-size="md"
                      data-full-radius
                      data-peel-ignore
                      style={{ scale: 1 / scale }}
                      aria-label={t.removeStamp(card.stamp)}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => (e.stopPropagation(), onRemoveStamp())}
                    >
                      <RiCloseLine className="aui-icon" />
                    </button>
                  </div>
                ) : (
                  <Image src={stampSrc(card.stamp)!} alt={t.stamp(card.stamp)} width={STAMP_ART} height={STAMP_ART} loading="eager" className={styles.stamp} draggable={false} />
                ))}
              {stampSlot && (
                <div className={`${styles.stamp} ${styles.stampSlot}`} data-near={stampSlot === "near" || undefined} data-stamp-slot aria-hidden>
                  {!card.stamp && t.stampSpot}
                </div>
              )}
              <div className={styles.message}>
                {onEdit ? (
                  <>
                    <Editable as="h1" className={styles.title} value={card.title} placeholder={t.title} max={LIMITS.title} onChange={(v) => onEdit("title", v)} />
                    <Editable as="p" className={styles.wish} value={card.wish} placeholder={t.wish} max={LIMITS.wish} multiline onChange={(v) => onEdit("wish", v)} />
                  </>
                ) : (
                  <>
                    <h1 className={styles.title}>{card.title || t.title}</h1>
                    <p className={styles.wish}>{card.wish || t.wish}</p>
                  </>
                )}
              </div>
              <p className={styles.signature}>
                {t.love}{" "}
                {onEdit ? <Editable as="span" className={styles.name} value={card.name} placeholder={t.name} max={LIMITS.name} onChange={(v) => onEdit("name", v)} /> : card.name || t.name}
              </p>
              {/* Figma Cover: a hand-drawn arrow pointing at the bottom-right corner */}
              {peelable && (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element -- small static SVG */}
                  <img src="/card/peel-arrow.svg" alt="" className={styles.hintArrow} draggable={false} />
                  <p className={styles.hintText}>
                    {t.peel.map((line, i) => (
                      <span key={i}>
                        {i > 0 && <br />}
                        {line}
                      </span>
                    ))}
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
