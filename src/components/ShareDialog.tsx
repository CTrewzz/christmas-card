"use client";

import { RiCheckLine, RiErrorWarningLine, RiFileCopyLine, RiLinkM } from "@remixicon/react";
import { useEffect, useRef, useState } from "react";
import styles from "./ShareDialog.module.css";

export type ShareState = { status: "closed" } | { status: "done"; url: string } | { status: "error"; error: string };

type Props = { state: ShareState; onClose: () => void; onRetry: () => void };

/** Shows the card's share link with a copy button, or why sharing failed. */
export function ShareDialog({ state, onClose, onRetry }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);
  const open = state.status !== "closed";
  // each new link starts uncopied
  const [shown, setShown] = useState(state);
  if (state !== shown) {
    setShown(state);
    setCopied(false);
  }

  useEffect(() => {
    const dialog = dialogRef.current!;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  async function copy(url: string) {
    await navigator.clipboard.writeText(url).catch(() => null);
    setCopied(true);
  }

  return (
    <dialog
      ref={dialogRef}
      className="aui-modal"
      style={{ margin: "auto", padding: 0, border: 0 }}
      aria-labelledby="share-title"
      onCancel={(e) => (e.preventDefault(), onClose())}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="aui-modal__header" data-size="md">
        <span className="aui-modal__icon" data-status={state.status === "error" ? "error" : undefined}>
          {state.status === "error" ? <RiErrorWarningLine className="aui-icon" /> : <RiLinkM className="aui-icon" />}
        </span>
        <div className="aui-modal__titles">
          <h2 id="share-title" className="aui-modal__title label-md" style={{ margin: 0 }}>
            {state.status === "error" ? "Your card couldn't be shared" : "Your card is ready"}
          </h2>
          <p className="aui-modal__desc paragraph-sm" style={{ margin: 0 }}>
            {state.status === "error" ? state.error : "Anyone with this link can open your card."}
          </p>
        </div>
      </div>

      {state.status === "done" && (
        <div className="aui-modal__body">
          <div className="aui-input" data-size="md">
            <div className="aui-input__main">
              <input className="aui-input__el paragraph-sm" value={state.url} readOnly aria-label="Card link" onFocus={(e) => e.target.select()} />
            </div>
            <div className="aui-input__addon" data-side="end" data-kind="button">
              <button type="button" className={`aui-btn ${styles.copy}`} data-type="neutral" data-variant="ghost" data-size="md" onClick={() => copy(state.url)}>
                {copied ? <RiCheckLine className="aui-icon" /> : <RiFileCopyLine className="aui-icon" />}
                <span className="aui-btn__text label-sm" aria-live="polite">
                  {copied ? "Copied" : "Copy Link"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="aui-modal__footer">
        <div className="aui-modal__footer-actions">
          {state.status === "error" && (
            <button type="button" className="aui-btn" data-type="neutral" data-variant="stroke" data-size="sm" onClick={onRetry}>
              <span className="aui-btn__text label-sm">Try Again</span>
            </button>
          )}
          <button type="button" className="aui-btn" data-type="primary" data-variant="filled" data-size="sm" onClick={onClose} autoFocus>
            <span className="aui-btn__text label-sm">Done</span>
          </button>
        </div>
      </div>
    </dialog>
  );
}
