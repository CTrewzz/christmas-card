"use client";

import { RiEmojiStickerLine, RiMailLine, RiRestartLine, RiShareForwardLine } from "@remixicon/react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { EMPTY_CARD, fromLayout, IMAGE_TYPES, LIMITS, missingFields, parseCard, sideOf, type CardData, type FieldErrors } from "@/lib/card";
import { loadDraft, saveDraft } from "@/lib/draft";
import { rememberMine } from "@/lib/mine";
import { STAMP_ART, STAMP_PAGES, STAMP_SIZE, STAMP_SNAP, STAMPS, stampCentre } from "@/lib/stamps";
import { STICKER_ART, STICKER_PAGES, STICKER_SIZE, STICKERS } from "@/lib/stickers";
import { Card, useFitScale } from "./Card";
import styles from "./Controls.module.css";
import { CropDialog } from "./CropDialog";
import { EditDrawer } from "./EditDrawer";
import { setAt, toDataUrl } from "./ImageUploads";
import { gsap, reducedMotion, useGSAP } from "./motion";
import { ShareDialog, type ShareState } from "./ShareDialog";
import { StartOverDialog } from "./StartOverDialog";
import { StickerLayer } from "./StickerLayer";
import { preloadWheel, StickerWheel } from "./StickerWheel";
import { useText } from "./TextProvider";

/** The sender's screen: an empty card to fill in with the drawer, decorate with stickers and share as a link. */
export function CardEditor() {
  const { scale, layout } = useFitScale();
  const t = useText();
  const stageRef = useRef<HTMLDivElement>(null);
  const [card, setCard] = useState<CardData>(EMPTY_CARD);
  const [revealed, setRevealed] = useState(false);

  // Drawer: edits are live; Cancel puts back the card as it was when the drawer opened.
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const beforeEdit = useRef(card);
  function openDrawer(withErrors: FieldErrors = {}) {
    beforeEdit.current = card;
    setErrors(withErrors);
    setDrawerOpen(true);
  }
  function onChange(next: CardData) {
    setCard(next);
    // clear an error as soon as its field is filled in
    if (Object.keys(errors).length) setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k in missingFields(next))));
  }
  function save() {
    const missing = missingFields(card);
    if (Object.keys(missing).length) return setErrors(missing);
    setDrawerOpen(false);
  }

  // Stickers and stamps each have a wheel above the toolbar; one is open at a time.
  const [selected, setSelected] = useState<string | null>(null);
  const [dropped, setDropped] = useState<{ id: string; tilt?: number } | null>(null);
  const [wheel, setWheel] = useState<"stickers" | "stamps" | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const wheelRef = useRef<HTMLDivElement>(null);
  function showWheel(open: "stickers" | "stamps" | null) {
    const el = wheelRef.current;
    if (open === "stamps") setRevealed(false); // stamps go on the message side
    if (open || !el || reducedMotion()) return setWheel(open);
    gsap.to(el, { scale: 0.6, opacity: 0, duration: 0.15, ease: "power2.in", overwrite: true, onComplete: () => setWheel(null) });
  }
  // stamps only go on the message side, so their wheel closes when the photos show
  if (revealed && wheel === "stamps") setWheel(null);
  // Close the wheel on a click outside it or Escape.
  useEffect(() => {
    if (!wheel) return;
    const onDown = (e: PointerEvent) => !rootRef.current?.contains(e.target as Node) && showWheel(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && showWheel(null);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [wheel]);

  /** Drop a sticker under the pointer (only onto the card), or near the middle of the card when clicked.
   * It goes on the side being shown: the message, or the photos. */
  function addSticker(index: number, at: { x: number; y: number } | null, tilt?: number) {
    showWheel(null);
    const rect = stageRef.current!.getBoundingClientRect();
    if (at && (at.x < rect.left || at.x > rect.right || at.y < rect.top || at.y > rect.bottom)) return;
    const jitter = () => (at ? 0 : (Math.random() - 0.5) * 120);
    const x = at ? (at.x - rect.left) / scale : layout.w / 2 + jitter();
    const y = at ? (at.y - rect.top) / scale : layout.h / 2 + jitter();
    const id = `sticker-${Date.now().toString(36)}`;
    // placed in this layout's units, saved in landscape units like every sticker
    const placed = fromLayout({ id, sticker: STICKERS[index].name, x: x - STICKER_SIZE / 2, y: y - STICKER_SIZE / 2, size: STICKER_SIZE }, layout);
    setCard((c) => ({ ...c, stickers: [...c.stickers, { ...placed, ...(revealed && { side: "back" as const }) }] }));
    setDropped({ id, tilt });
  }

  // Stamps: dragged from their wheel to the spot in the cover's corner. Let go anywhere near it and it snaps in;
  // further away it goes back. A click puts it straight in. A new stamp replaces the old one.
  const [stampDrag, setStampDrag] = useState<"idle" | "near" | null>(null);
  // how the last stamp arrived, for its landing animation: from where it was let go (card units from the spot), or a click
  const [stampDrop, setStampDrop] = useState<{ n: number; dx: number; dy: number; hit: boolean; tilt?: number } | null>(null);
  /** Screen point to card units from the stamp spot's centre. */
  function fromSpot(at: { x: number; y: number }) {
    const rect = stageRef.current!.getBoundingClientRect();
    const c = stampCentre(layout);
    return { dx: (at.x - rect.left) / scale - c.x, dy: (at.y - rect.top) / scale - c.y };
  }
  const nearSpot = (at: { x: number; y: number }) => {
    const { dx, dy } = fromSpot(at);
    return Math.hypot(dx, dy) <= STAMP_SNAP;
  };
  function addStamp(index: number, at: { x: number; y: number } | null, tilt?: number) {
    showWheel(null);
    const off = at ? fromSpot(at) : { dx: 0, dy: 0 };
    const hit = !at || Math.hypot(off.dx, off.dy) <= STAMP_SNAP;
    if (hit) setCard((c) => ({ ...c, stamp: STAMPS[index].name }));
    setStampDrop((d) => ({ n: (d?.n ?? 0) + 1, ...off, hit, tilt }));
  }
  useGSAP(
    () => {
      if (!stampDrop || reducedMotion()) return;
      const stage = stageRef.current;
      if (!stampDrop.hit) {
        // missed: nudge the spot (or the stamp already there) to show where it goes
        const target = stage?.querySelector("[data-stamp-slot], [data-stamp]");
        if (target) gsap.fromTo(target, { scale: 1.15 }, { scale: 1, duration: 0.6, ease: "elastic.out(1, 0.35)", clearProps: "scale" });
        return;
      }
      const img = stage?.querySelector("[data-stamp] img");
      if (!img) return;
      // from where it was let go, still leaning as it was in the wind, into the spot
      if (stampDrop.dx || stampDrop.dy) gsap.from(img, { x: stampDrop.dx, y: stampDrop.dy, rotate: stampDrop.tilt ?? gsap.utils.random(-8, 8), duration: 0.5, ease: "back.out(1.6)" });
      else gsap.from(img, { scale: 1.25, rotate: gsap.utils.random(-10, 10), duration: 0.5, ease: "elastic.out(1, 0.5)" });
    },
    { dependencies: [stampDrop] },
  );

  // Photos picked straight from an empty frame on the card; like the drawer, the crop opens once one is in.
  const [uploads, setUploads] = useState<Record<number, "progress" | "error">>({});
  const [cropping, setCropping] = useState<number | null>(null);
  async function addPhoto(i: number, file: File) {
    const ok = IMAGE_TYPES.includes(file.type) && file.size <= LIMITS.imageBytes;
    setUploads((u) => ({ ...u, [i]: ok ? "progress" : "error" }));
    if (!ok) return;
    try {
      const src = await toDataUrl(file);
      setCard((c) => ({ ...c, images: setAt(c.images, i, { src }) }));
      setUploads((u) => Object.fromEntries(Object.entries(u).filter(([k]) => Number(k) !== i)));
      setCropping(i);
    } catch {
      setUploads((u) => ({ ...u, [i]: "error" }));
    }
  }

  // Share: saves the card and shows its link. An unchanged card reuses the last link.
  const [sharing, setSharing] = useState(false);
  const [share, setShare] = useState<ShareState>({ status: "closed" });
  const lastShared = useRef<{ json: string; url: string } | null>(null);
  async function shareCard() {
    const missing = missingFields(card);
    if (Object.keys(missing).length) return openDrawer(missing);
    // photos in frames the chosen layout no longer has stay in the draft (switching back restores them) but aren't shared
    const json = JSON.stringify({ ...card, images: card.images.slice(0, card.frames) });
    if (lastShared.current?.json === json) return setShare({ status: "done", url: lastShared.current.url });
    setSharing(true);
    try {
      const res = await fetch("/api/cards", { method: "POST", headers: { "Content-Type": "application/json" }, body: json });
      const data: { id?: string; url?: string; error?: string } = await res.json().catch(() => ({}));
      if (!res.ok || !data.id) throw new Error(data.error ?? t.saveFailed);
      const url = data.url ?? `${location.origin}/c/${data.id}`;
      rememberMine(data.id);
      lastShared.current = { json, url };
      setShare({ status: "done", url });
    } catch (e) {
      setShare({ status: "error", error: e instanceof Error && e.message !== "Failed to fetch" ? e.message : t.offline });
    } finally {
      setSharing(false);
    }
  }

  /** Blank card, message side up. The autosave below then keeps the blank one. */
  const [confirmingStartOver, setConfirmingStartOver] = useState(false);
  function startOver() {
    setConfirmingStartOver(false);
    setDrawerOpen(false); // when asked from the drawer: show the blank card
    setCard(EMPTY_CARD);
    setRevealed(false);
    setSelected(null);
    setErrors({});
    setUploads({});
    lastShared.current = null;
    beforeEdit.current = EMPTY_CARD; // so the drawer's ✕ doesn't bring the old card back
  }

  // Keep the card, the side shown and the last link in this browser, so a refresh picks up where it left off.
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    void loadDraft().then((d) => {
      const saved = parseCard(d?.card);
      if (typeof saved !== "string") {
        setCard(saved);
        setRevealed(d?.revealed === true);
        lastShared.current = d?.shared ?? null;
      }
      setLoaded(true);
    });
  }, []);
  useEffect(() => {
    if (!loaded) return; // don't overwrite the saved card with the empty one before it's read
    // shortcut: a refresh within 300ms of the last keystroke loses that keystroke; save on pagehide if that matters
    const t = setTimeout(() => void saveDraft({ card, revealed, shared: lastShared.current }), 300);
    return () => clearTimeout(t);
  }, [loaded, card, revealed, share]); // share: a new link is in lastShared

  // the card mounts once the draft is in, so it doesn't flash empty or peel open on load
  if (!loaded) return null;
  return (
    <>
      <Card
        card={card}
        open={revealed}
        onOpenChange={setRevealed}
        scale={scale}
        layout={layout}
        stageRef={stageRef}
        snapshotKey={selected}
        stampSlot={stampDrag ?? (card.stamp ? undefined : "idle")}
        onRemoveStamp={() => setCard((c) => ({ ...c, stamp: null }))}
        onEdit={(field, value) => onChange({ ...card, [field]: value })}
        onAddPhoto={addPhoto}
        onPickLayout={(frames) => setCard((c) => ({ ...c, frames }))}
        onRemovePhoto={(i) => setCard((c) => ({ ...c, images: setAt(c.images, i, null) }))}
        uploads={uploads}
        stickers={(side) => (
          <StickerLayer
            stickers={card.stickers.filter((s) => sideOf(s) === side)}
            scale={scale}
            layout={layout}
            // an edit on one side replaces that side's stickers and keeps the other side's
            onChange={(next) => setCard((c) => ({ ...c, stickers: [...c.stickers.filter((s) => sideOf(s) !== side), ...next] }))}
            selected={selected}
            onSelect={setSelected}
            dropped={dropped}
          />
        )}
      />

      {/* switch between the message and the photos while editing; same state as peeling by hand */}
      <div className={`aui-seg ${styles.sides}`} role="radiogroup" aria-label={t.cardSide}>
        {([false, true] as const).map((images) => (
          <button key={String(images)} type="button" role="radio" aria-checked={revealed === images} className="aui-seg__item aui-reset label-sm" onClick={() => setRevealed(images)}>
            {images ? t.images : t.message}
          </button>
        ))}
      </div>

      <div ref={rootRef} className={styles.root}>
        {wheel === "stickers" && <StickerWheel key="stickers" ref={wheelRef} size={STICKER_SIZE * scale} artWidth={STICKER_ART} items={STICKERS} pages={STICKER_PAGES} kind="sticker" onPick={addSticker} />}
        {wheel === "stamps" && (
          <StickerWheel
            key="stamps"
            ref={wheelRef}
            size={STAMP_SIZE * scale}
            artWidth={STAMP_ART}
            items={STAMPS}
            pages={STAMP_PAGES}
            kind="stamp"
            onPick={addStamp}
            onMove={(at) => setStampDrag(at ? (nearSpot(at) ? "near" : "idle") : null)}
          />
        )}
        <div className={styles.controls}>
          <button type="button" className="aui-btn" data-type="neutral" data-variant="stroke" data-size="md" onClick={() => openDrawer()}>
            <span className="aui-btn__text label-sm">{t.editCard}</span>
          </button>
          <button
            type="button"
            className={`aui-btn ${styles.iconOnly}`}
            data-type="neutral"
            data-variant="ghost"
            data-size="md"
            aria-expanded={wheel === "stickers"}
            onPointerEnter={() => preloadWheel(STICKERS, STICKER_PAGES)}
            onFocus={() => preloadWheel(STICKERS, STICKER_PAGES)}
            onClick={() => showWheel(wheel === "stickers" ? null : "stickers")}
          >
            <RiEmojiStickerLine className="aui-icon" />
            <span className="aui-btn__text label-sm">{t.stickers}</span>
          </button>
          {/* on the photos side the Stamps button folds away, right edge first */}
          <div className={styles.collapse} data-collapsed={revealed || undefined} inert={revealed}>
            <div>
              <button
                type="button"
                className={`aui-btn ${styles.iconOnly}`}
                data-type="neutral"
                data-variant="ghost"
                data-size="md"
                aria-expanded={wheel === "stamps"}
                onPointerEnter={() => preloadWheel(STAMPS, STAMP_PAGES)}
                onFocus={() => preloadWheel(STAMPS, STAMP_PAGES)}
                onClick={() => showWheel(wheel === "stamps" ? null : "stamps")}
              >
                <RiMailLine className="aui-icon" />
                <span className="aui-btn__text label-sm">{t.stamps}</span>
              </button>
            </div>
          </div>
        </div>

        {/* sharing is the card's last step, so it stands apart from the editing tools: top right, or under the tools on phones */}
        <div className={styles.actions} style={{ "--card-w": `${layout.w * scale}px` } as CSSProperties}>
          <button type="button" className="aui-btn" data-type="primary" data-variant="filled" data-size="md" onClick={shareCard} disabled={sharing} aria-busy={sharing}>
            <RiShareForwardLine className="aui-icon" />
            <span className="aui-btn__text label-sm">{sharing ? t.sharing : t.shareCard}</span>
          </button>
          {/* asks in a modal before clearing, like the drawer's Start Over */}
          <button type="button" className={`aui-btn ${styles.corner}`} data-type="neutral" data-variant="stroke" data-size="md" data-icon-only title={t.startOver} onClick={() => setConfirmingStartOver(true)}>
            <RiRestartLine className="aui-icon" />
            <span className="aui-btn__text label-sm">{t.startOver}</span>
          </button>
        </div>
      </div>

      <EditDrawer
        open={drawerOpen}
        card={card}
        errors={errors}
        onChange={onChange}
        onImages={(update) => setCard((c) => ({ ...c, images: update(c.images) }))}
        onSave={save}
        onStartOver={() => setConfirmingStartOver(true)}
        onCancel={() => {
          setCard(beforeEdit.current);
          setDrawerOpen(false);
        }}
        onDismiss={() => {
          setErrors({});
          setDrawerOpen(false);
        }}
      />
      <CropDialog
        photo={cropping === null ? null : (card.images[cropping] ?? null)}
        onApply={(crop) => {
          const i = cropping!;
          setCard((c) => ({ ...c, images: c.images[i] ? setAt(c.images, i, { ...c.images[i]!, crop }) : c.images }));
          setCropping(null);
        }}
        onClose={() => setCropping(null)}
      />
      <StartOverDialog open={confirmingStartOver} onConfirm={startOver} onClose={() => setConfirmingStartOver(false)} />
      <ShareDialog state={share} onClose={() => setShare({ status: "closed" })}
        onRetry={shareCard}
        onNewCard={() => {
          startOver();
          setShare({ status: "closed" });
        }}
      />
    </>
  );
}
