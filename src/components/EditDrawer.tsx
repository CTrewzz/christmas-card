"use client";

import { RiCloseLine, RiErrorWarningFill, RiInformationFill } from "@remixicon/react";
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { LIMITS, type CardData, type FieldErrors, type Photo, type TextField } from "@/lib/card";
import styles from "./EditDrawer.module.css";
import { ImageUploads } from "./ImageUploads";

type Props = {
  open: boolean;
  card: CardData;
  errors: FieldErrors;
  /** Every keystroke and image goes straight to the card, so the change shows as you type. */
  onChange: (card: CardData) => void;
  /** Images arrive one by one, so they are added with a functional update. */
  onImages: (update: (images: (Photo | null)[]) => (Photo | null)[]) => void;
  onSave: () => void;
  /** Clear the whole card (text, photos, stickers), after a second tap to confirm. */
  onStartOver: () => void;
  /** Close without keeping the changes made since the drawer opened (the ✕ button). */
  onCancel: () => void;
  /** Click outside or Escape: close and keep everything, even with required fields still empty. */
  onDismiss: () => void;
};

export function EditDrawer({ open, card, errors, onChange, onImages, onSave, onStartOver, onCancel, onDismiss }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  // counts openings, so the image field can clear the last visit's failed uploads
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  // Start Over asks once ("Clear Everything?") before clearing
  const [confirming, setConfirming] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    setConfirming(false);
    if (open) setSession((n) => n + 1);
  }

  useEffect(() => {
    const dialog = dialogRef.current!;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const set = (key: TextField) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange({ ...card, [key]: e.target.value });

  return (
    <dialog
      ref={dialogRef}
      className={`aui-drawer ${styles.drawer}`}
      aria-labelledby="edit-card-title"
      // only the dialog's own Escape: a file picker closed without a choice fires a bubbling "cancel" on its input
      onCancel={(e) => e.target === e.currentTarget && (e.preventDefault(), onDismiss())}
      onClick={(e) => e.target === e.currentTarget && onDismiss()}
    >
      <div className={styles.panel}>
        <header className="aui-drawer__header" data-size="sm">
          <div className="aui-drawer__titles">
            <h2 id="edit-card-title" className="label-lg" style={{ margin: 0 }}>
              Edit Card
            </h2>
          </div>
          <button type="button" className="aui-cbtn" data-variant="ghost" data-size="lg" aria-label="Close without saving" onClick={onCancel}>
            <RiCloseLine className="aui-icon" />
          </button>
        </header>

        <form
          id="edit-card-form"
          className={`aui-drawer__body ${styles.body}`}
          noValidate
          onSubmit={(e) => (e.preventDefault(), onSave())}
        >
          <Field id="title" label="Title" required error={errors.title} hint="Give your best title">
            <div className="aui-input" data-size="md" data-state={errors.title ? "error" : undefined}>
              <div className="aui-input__main">
                <input id="title" className="aui-input__el paragraph-sm" placeholder="Title" maxLength={LIMITS.title} value={card.title} onChange={set("title")} autoFocus aria-invalid={!!errors.title} aria-describedby="title-hint" />
              </div>
            </div>
          </Field>

          <Field id="wish" label="Your Wish" required error={errors.wish} hint={`${card.wish.length}/${LIMITS.wish} characters`} info>
            <div className="aui-textarea" data-state={errors.wish ? "error" : undefined}>
              <textarea
                id="wish"
                className="aui-textarea__el paragraph-sm"
                placeholder="May this festive season bring you an abundance of happiness, laughter, and unforgettable memories. Here's to a holiday filled with warmth and light!"
                maxLength={LIMITS.wish}
                rows={3}
                value={card.wish}
                onChange={set("wish")}
                aria-invalid={!!errors.wish}
                aria-describedby="wish-hint"
              />
            </div>
          </Field>

          <Field id="name" label="Your Name" required error={errors.name}>
            <div className="aui-input" data-size="md" data-state={errors.name ? "error" : undefined}>
              <div className="aui-input__main">
                <input id="name" className="aui-input__el paragraph-sm" placeholder="Name" maxLength={LIMITS.name} value={card.name} onChange={set("name")} autoComplete="name" aria-invalid={!!errors.name} aria-describedby="name-hint" />
              </div>
            </div>
          </Field>

          <ImageUploads images={card.images} onImages={onImages} session={session} />
        </form>

        <footer className="aui-drawer__footer" data-stretch>
          <button
            type="button"
            className="aui-btn"
            data-type={confirming ? "error" : "neutral"}
            data-variant={confirming ? "filled" : "ghost"}
            data-size="md"
            onClick={() => {
              if (!confirming) return setConfirming(true);
              setConfirming(false);
              onStartOver();
              setSession((n) => n + 1); // drop failed uploads from the old card too
            }}
            onBlur={() => setConfirming(false)}
          >
            <span className="aui-btn__text label-sm" aria-live="polite">
              {confirming ? "Clear Everything?" : "Start Over"}
            </span>
          </button>
          <button type="submit" form="edit-card-form" className="aui-btn" data-type="neutral" data-variant="stroke" data-size="md">
            <span className="aui-btn__text label-sm">Save Changes</span>
          </button>
        </footer>
      </div>
    </dialog>
  );
}

/** Align UI field: label with a required mark, the control, and a hint that turns into the error. */
function Field({ id, label, required, error, hint, info, children }: { id: string; label: string; required?: boolean; error?: string; hint?: string; info?: boolean; children: ReactNode }) {
  return (
    <div className="aui-field">
      <label htmlFor={id} className="aui-label label-sm">
        {label}
        {required && <span className="aui-label__req">*</span>}
      </label>
      {children}
      {(error || hint) && (
        <p id={`${id}-hint`} className="aui-hint paragraph-xs" data-state={error ? "error" : undefined} style={{ margin: 0 }}>
          {error ? <RiErrorWarningFill className="aui-icon" /> : info && <RiInformationFill className="aui-icon" />}
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
