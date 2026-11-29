"use client";

import Link from "next/link";
import { useState } from "react";
import { sideOf, type CardData } from "@/lib/card";
import { Card, useFitScale } from "./Card";
import styles from "./Controls.module.css";
import { StickerLayer } from "./StickerLayer";

/** What the recipient sees: the message first; opening the card shows the photos. */
export function SharedCard({ card }: { card: CardData }) {
  const scale = useFitScale();
  const [revealed, setRevealed] = useState(false);
  const hasPhotos = card.images.length > 0;
  const toggle = () => hasPhotos && setRevealed((r) => !r);

  return (
    <>
      <Card card={card} open={revealed} onOpenChange={setRevealed} peelable={hasPhotos} scale={scale} onClick={() => setRevealed(false)}
        stickers={(side) => <StickerLayer stickers={card.stickers.filter((s) => sideOf(s) === side)} scale={scale} />}
      />
      <div className={styles.root}>
        <div className={styles.controls}>
          {hasPhotos && (
            <button type="button" className="aui-btn" data-type="primary" data-variant="filled" data-size="md" onClick={toggle}>
              <span className="aui-btn__text label-sm">{revealed ? "Close Card" : "Open Card"}</span>
            </button>
          )}
          <Link className="aui-btn" data-type="neutral" data-variant="stroke" data-size="md" href="/">
            <span className="aui-btn__text label-sm">Make Your Own</span>
          </Link>
        </div>
      </div>
    </>
  );
}
