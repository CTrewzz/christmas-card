"use client";

import { RiRestartLine } from "@remixicon/react";
import { useEffect, useRef } from "react";
import { useText } from "./TextProvider";

/** Asks before Start Over clears the whole card; the corner button and the drawer both open it. */
export function StartOverDialog({ open, onConfirm, onClose }: { open: boolean; onConfirm: () => void; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const t = useText();

  useEffect(() => {
    const dialog = dialogRef.current!;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="aui-modal"
      style={{ margin: "auto", padding: 0, border: 0, width: 400 }}
      aria-labelledby="start-over-title"
      aria-describedby="start-over-desc"
      onCancel={(e) => (e.preventDefault(), onClose())}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      {/* icon level with the title, not centred on the longer description */}
      <div className="aui-modal__header" data-size="md" style={{ alignItems: "flex-start" }}>
        <span className="aui-modal__icon" data-status="error">
          <RiRestartLine className="aui-icon" />
        </span>
        <div className="aui-modal__titles">
          <h2 id="start-over-title" className="aui-modal__title label-md" style={{ margin: 0 }}>
            {t.clearEverything}
          </h2>
          <p id="start-over-desc" className="aui-modal__desc paragraph-sm" style={{ margin: 0 }}>
            {t.clearEverythingDesc}
          </p>
        </div>
      </div>
      <div className="aui-modal__footer">
        <div className="aui-modal__footer-actions">
          {/* the safe choice has focus, so Enter doesn't clear the card */}
          <button type="button" className="aui-btn" data-type="neutral" data-variant="stroke" data-size="sm" onClick={onClose} autoFocus>
            <span className="aui-btn__text label-sm">{t.cancel}</span>
          </button>
          <button type="button" className="aui-btn" data-type="error" data-variant="filled" data-size="sm" onClick={onConfirm}>
            <span className="aui-btn__text label-sm">{t.startOver}</span>
          </button>
        </div>
      </div>
    </dialog>
  );
}
