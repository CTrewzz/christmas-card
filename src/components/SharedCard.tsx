"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { sideOf, type CardData } from "@/lib/card";
import { isMine } from "@/lib/mine";
import { Card, useFitScale } from "./Card";
import styles from "./Controls.module.css";
import { StickerLayer } from "./StickerLayer";
import { useText } from "./TextProvider";

const noSubscribe = () => () => {};

/** What the recipient sees: only the card, which they peel open (the hint shows where) to reach the photos.
 * Once it's been opened, a single button invites them to make a card of their own (not on cards you sent yourself). */
export function SharedCard({ id, card }: { id: string; card: CardData }) {
  const { scale, layout } = useFitScale();
  const t = useText();
  const hasPhotos = card.images.some(Boolean);
  const [revealed, setRevealed] = useState(false);
  // a card with no photos can't be opened, so its invitation shows from the start
  const [invited, setInvited] = useState(!hasPhotos);
  // read after hydration (the server can't know), so the sender looking at their own link isn't invited
  const mine = useSyncExternalStore(noSubscribe, () => isMine(id), () => true);
  const onOpenChange = (open: boolean) => {
    setRevealed(open);
    if (open) setInvited(true);
  };

  return (
    <>
      <Card
        card={card}
        open={revealed}
        onOpenChange={onOpenChange}
        peelable={hasPhotos}
        scale={scale}
        layout={layout}
        onClick={() => setRevealed(false)}
        stickers={(side) => <StickerLayer stickers={card.stickers.filter((s) => sideOf(s) === side)} scale={scale} layout={layout} />}
      />
      {invited && !mine && (
        <div className={`${styles.root} ${styles.invite}`}>
          <div className={styles.controls}>
            <Link className="aui-btn" data-type="primary" data-variant="filled" data-size="md" href="/">
              <span className="aui-btn__text label-sm">{t.createYourCard}</span>
            </Link>
          </div>
        </div>
      )}
    </>
  );
}
