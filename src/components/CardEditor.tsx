"use client";

import { RiFunctionAddLine } from "@remixicon/react";
import { useEffect, useRef, useState } from "react";
import { EMPTY_CARD, fromLayout, missingFields, parseCard, sideOf, type CardData, type FieldErrors } from "@/lib/card";
import { loadDraft, saveDraft } from "@/lib/draft";
import { rememberMine } from "@/lib/mine";
import { STICKER_SIZE, STICKERS } from "@/lib/stickers";
import { Card, useFitScale } from "./Card";
import styles from "./Controls.module.css";
import { EditDrawer } from "./EditDrawer";
import { gsap, reducedMotion } from "./motion";
import { ShareDialog, type ShareState } from "./ShareDialog";
import { StickerLayer } from "./StickerLayer";
import { StickerWheel } from "./StickerWheel";

/** The sender's screen: an empty card to fill in with the drawer, decorate with stickers and share as a link. */
export function CardEditor() {
  const { scale, layout } = useFitScale();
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

  // Stickers
  const [selected, setSelected] = useState<string | null>(null);
  const [dropped, setDropped] = useState<string | null>(null);
  const [wheelOpen, setWheelOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const wheelRef = useRef<HTMLDivElement>(null);
  function showWheel(open: boolean) {
    const wheel = wheelRef.current;
    if (open || !wheel || reducedMotion()) return setWheelOpen(open);
    gsap.to(wheel, { scale: 0.6, opacity: 0, duration: 0.15, ease: "power2.in", overwrite: true, onComplete: () => setWheelOpen(false) });
  }
  // Close the wheel on a click outside it or Escape.
  useEffect(() => {
    if (!wheelOpen) return;
    const onDown = (e: PointerEvent) => !rootRef.current?.contains(e.target as Node) && showWheel(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && showWheel(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [wheelOpen]);

  /** Drop a sticker under the pointer (only onto the card), or near the middle of the card when clicked.
   * It goes on the side being shown: the message, or the photos. */
  function addSticker(index: number, at: { x: number; y: number } | null) {
    showWheel(false);
    const rect = stageRef.current!.getBoundingClientRect();
    if (at && (at.x < rect.left || at.x > rect.right || at.y < rect.top || at.y > rect.bottom)) return;
    const jitter = () => (at ? 0 : (Math.random() - 0.5) * 120);
    const x = at ? (at.x - rect.left) / scale : layout.w / 2 + jitter();
    const y = at ? (at.y - rect.top) / scale : layout.h / 2 + jitter();
    const id = `sticker-${Date.now().toString(36)}`;
    // placed in this layout's units, saved in landscape units like every sticker
    const placed = fromLayout({ id, sticker: STICKERS[index].name, x: x - STICKER_SIZE / 2, y: y - STICKER_SIZE / 2, size: STICKER_SIZE }, layout);
    setCard((c) => ({ ...c, stickers: [...c.stickers, { ...placed, ...(revealed && { side: "back" as const }) }] }));
    setDropped(id);
  }

  // Share: saves the card and shows its link. An unchanged card reuses the last link.
  const [sharing, setSharing] = useState(false);
  const [share, setShare] = useState<ShareState>({ status: "closed" });
  const lastShared = useRef<{ json: string; url: string } | null>(null);
  async function shareCard() {
    const missing = missingFields(card);
    if (Object.keys(missing).length) return openDrawer(missing);
    const json = JSON.stringify(card);
    if (lastShared.current?.json === json) return setShare({ status: "done", url: lastShared.current.url });
    setSharing(true);
    try {
      const res = await fetch("/api/cards", { method: "POST", headers: { "Content-Type": "application/json" }, body: json });
      const data: { id?: string; url?: string; error?: string } = await res.json().catch(() => ({}));
      if (!res.ok || !data.id) throw new Error(data.error ?? "Your card couldn't be saved. Try again.");
      const url = data.url ?? `${location.origin}/c/${data.id}`;
      rememberMine(data.id);
      lastShared.current = { json, url };
      setShare({ status: "done", url });
    } catch (e) {
      setShare({ status: "error", error: e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Check your connection and try again." });
    } finally {
      setSharing(false);
    }
  }

  /** Blank card, message side up. The autosave below then keeps the blank one. */
  function startOver() {
    setCard(EMPTY_CARD);
    setRevealed(false);
    setSelected(null);
    setErrors({});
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
      <div className={`aui-seg ${styles.sides}`} role="radiogroup" aria-label="Card side">
        {(["Message", "Images"] as const).map((label) => {
          const checked = revealed === (label === "Images");
          return (
            <button key={label} type="button" role="radio" aria-checked={checked} className="aui-seg__item aui-reset label-sm" onClick={() => setRevealed(label === "Images")}>
              {label}
            </button>
          );
        })}
      </div>

      <div ref={rootRef} className={styles.root}>
        {wheelOpen && <StickerWheel ref={wheelRef} size={STICKER_SIZE * scale} onSticker={addSticker} />}
        <div className={styles.controls}>
          <button type="button" className="aui-btn" data-type="primary" data-variant="filled" data-size="md" onClick={() => openDrawer()}>
            <span className="aui-btn__text label-sm">Edit Card</span>
          </button>
          <button type="button" className="aui-btn" data-type="neutral" data-variant="stroke" data-size="md" onClick={shareCard} disabled={sharing} aria-busy={sharing}>
            <span className="aui-btn__text label-sm">{sharing ? "Sharing…" : "Share Card"}</span>
          </button>
          <button
            type="button"
            className="aui-btn"
            data-type="neutral"
            data-variant="ghost"
            data-size="md"
            aria-expanded={wheelOpen}
            onClick={() => showWheel(!wheelOpen)}
          >
            <RiFunctionAddLine className="aui-icon" />
            <span className="aui-btn__text label-sm">Stickers</span>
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
        onStartOver={startOver}
        onCancel={() => {
          setCard(beforeEdit.current);
          setDrawerOpen(false);
        }}
        onDismiss={() => {
          setErrors({});
          setDrawerOpen(false);
        }}
      />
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
