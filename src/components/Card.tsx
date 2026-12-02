"use client";

import { RiCloseLine, RiErrorWarningFill, RiImageAddLine, RiLoader2Fill } from "@remixicon/react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ElementType, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { CARD_H, CARD_W, IMAGE_TYPES, LANDSCAPE, LIMITS, PORTRAIT, type CardData, type CardSide, type Layout, type Photo, type TextField } from "@/lib/card";
import { stampSrc } from "@/lib/stamps";
import styles from "./Card.module.css";
import { PEEL_PAD, usePeel } from "./peel/usePeel";
import { useText } from "./TextProvider";

/** Photo slots on the back of the card, as top-left corners in card units: 3 × 2, or 2 × 3 in portrait.
 * The 280px frames are spaced evenly in the 1105 × 701 panel: 47 units apart (and from its edges) across the short side, ~67 along the long one. */
const slots = (portrait: boolean) =>
  Array.from({ length: 6 }, (_, i) => (portrait ? { left: 83 + 327 * (i % 2), top: 102 + 346 * Math.floor(i / 2) } : { left: 102 + 346 * (i % 3), top: 83 + 327 * Math.floor(i / 3) }));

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
export function Card({ card, open, onOpenChange, peelable = true, scale, layout, stageRef: outerStageRef, onClick, snapshotKey, stickers, stampSlot, onRemoveStamp, onEdit, onAddPhoto, uploads = {} }: Props) {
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
            {slots(portrait).map((pos, i) => {
              const photo = card.images[i];
              return (
                <li key={i} className={styles.slot} style={pos} data-filled={photo ? "" : undefined}>
                  {photo && <PhotoView photo={photo} alt={t.photo(i + 1)} className={styles.photo} />}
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
            {stickers?.("back")}
          </div>

          {/* the front, with padding so its snapshot includes the scalloped shadow and stickers over the edge */}
          <div ref={frontRef} className={styles.front} style={{ "--pad": `${PEEL_PAD}px` } as CSSProperties} data-hidden={peel.phase !== "closed" || undefined} aria-hidden={open}>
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
                    {/* eslint-disable-next-line @next/next/no-img-element -- static image drawn into the peel snapshot */}
                    <img src={stampSrc(card.stamp)} alt="" draggable={false} />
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
                  // eslint-disable-next-line @next/next/no-img-element -- static image drawn into the peel snapshot
                  <img src={stampSrc(card.stamp)} alt={t.stamp(card.stamp)} className={styles.stamp} draggable={false} />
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
