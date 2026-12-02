"use client";

import { RiCheckLine, RiErrorWarningLine, RiFileCopyLine, RiLinkM, RiMailLine, RiShareForwardLine, RiWhatsappLine } from "@remixicon/react";
import { useEffect, useRef, useState } from "react";
import type { Text } from "@/lib/text";
import styles from "./ShareDialog.module.css";
import { useText } from "./TextProvider";

export type ShareState = { status: "closed" } | { status: "done"; url: string } | { status: "error"; error: string };

/** onNewCard: the card is safe at its link, so starting another needs no confirmation. */
type Props = { state: ShareState; onClose: () => void; onRetry: () => void; onNewCard: () => void };

/** One-tap ways to send the link, as links the system hands to the right app. */
function sendLinks(url: string, t: Text) {
  const text = encodeURIComponent(`${t.shareMessage} ${url}`);
  return [
    { label: "Email", Icon: RiMailLine, href: `mailto:?subject=${encodeURIComponent(t.emailSubject)}&body=${encodeURIComponent(`${t.shareMessage}\n\n${url}`)}` },
    { label: "WhatsApp", Icon: RiWhatsappLine, href: `https://wa.me/?text=${text}`, newTab: true },
  ];
}

/** Shows the card's share link with a copy button, or why sharing failed. */
export function ShareDialog({ state, onClose, onRetry, onNewCard }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const t = useText();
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

  // clipboard can be refused (permissions, insecure origin): only say "Copied" when it worked; the field stays selectable
  function copy(url: string) {
    navigator.clipboard.writeText(url).then(() => setCopied(true), () => null);
  }

  // The system share sheet (phones, Safari on Mac, Windows). It needs a fresh tap, so it lives here rather than
  // on "Share Card", whose save request can outlast the tap. Closing the sheet rejects with AbortError: nothing to do.
  const canShare = typeof navigator !== "undefined" && "share" in navigator;
  function send(url: string) {
    navigator.share({ title: t.emailSubject, text: t.shareMessage, url }).catch(() => null);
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
            {state.status === "error" ? t.shareFailedTitle : t.readyTitle}
          </h2>
          <p className="aui-modal__desc paragraph-sm" style={{ margin: 0 }}>
            {state.status === "error" ? state.error : t.readyDesc}
          </p>
        </div>
      </div>

      {state.status === "done" && (
        <div className="aui-modal__body">
          <div className="aui-input" data-size="md">
            <div className="aui-input__main">
              <input className="aui-input__el paragraph-sm" value={state.url} readOnly aria-label={t.cardLink} onFocus={(e) => e.target.select()} />
            </div>
            <div className="aui-input__addon" data-side="end" data-kind="button">
              <button type="button" className={`aui-btn ${styles.copy}`} data-type="neutral" data-variant="ghost" data-size="md" onClick={() => copy(state.url)}>
                {copied ? <RiCheckLine className="aui-icon" /> : <RiFileCopyLine className="aui-icon" />}
                <span className="aui-btn__text label-sm" aria-live="polite">
                  {copied ? t.copied : t.copyLink}
                </span>
              </button>
            </div>
          </div>
          <div className={styles.send}>
            {/* the share sheet already lists Mail, Messages, WhatsApp and the rest, so the app links are only for browsers without one */}
            {canShare ? (
              <button type="button" className="aui-btn" data-type="primary" data-variant="filled" data-size="sm" onClick={() => send(state.url)}>
                <RiShareForwardLine className="aui-icon" />
                <span className="aui-btn__text label-sm">{t.send}</span>
              </button>
            ) : sendLinks(state.url, t).map(({ label, Icon, href, newTab }) => (
              <a key={label} href={href} className="aui-btn" data-type="neutral" data-variant="stroke" data-size="sm" {...(newTab && { target: "_blank", rel: "noopener noreferrer" })}>
                <Icon className="aui-icon" />
                <span className="aui-btn__text label-sm">{label}</span>
              </a>
            ))}
          </div>
        </div>
      )}

      <div className="aui-modal__footer">
        <div className="aui-modal__footer-actions">
          {state.status === "error" && (
            <button type="button" className="aui-btn" data-type="neutral" data-variant="stroke" data-size="sm" onClick={onRetry}>
              <span className="aui-btn__text label-sm">{t.tryAgain}</span>
            </button>
          )}
          {state.status === "done" && (
            <button type="button" className="aui-btn" data-type="neutral" data-variant="stroke" data-size="sm" onClick={onNewCard}>
              <span className="aui-btn__text label-sm">{t.newCard}</span>
            </button>
          )}
          <button type="button" className="aui-btn" data-type="primary" data-variant="filled" data-size="sm" onClick={onClose} autoFocus>
            <span className="aui-btn__text label-sm">{t.done}</span>
          </button>
        </div>
      </div>
    </dialog>
  );
}
