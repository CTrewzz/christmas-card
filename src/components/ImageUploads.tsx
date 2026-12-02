"use client";

import { RiAddLine, RiCloseLine, RiCropLine, RiDeleteBinLine, RiErrorWarningFill, RiImageEditLine, RiInformationFill, RiLoader2Fill, RiRefreshLine } from "@remixicon/react";
import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { IMAGE_TYPES, LIMITS, type Crop, type Photo } from "@/lib/card";
import { frameLayout, PhotoView } from "./Card";
import { CropDialog } from "./CropDialog";
import styles from "./ImageUploads.module.css";
import { useText } from "./TextProvider";

const PHOTO_MAX_SIDE = 960;
/** Local files load in milliseconds; keep the progress up long enough to be seen. */
const MIN_PROGRESS_MS = 700;
/** Phone photos are often 5–15 MB; they're shrunk to 960px in the browser, so only the original's size is limited. */
const MAX_MB = LIMITS.imageBytes / 1024 / 1024;

type Upload = { id: string; file: File; loaded: number; status: "progress" | "error"; reason?: string };
type Images = (Photo | null)[];

type Props = {
  images: Images;
  /** How many frames the card has; the picker above the tiles changes it, and only that many tiles show. */
  frames: number;
  onFrames: (frames: number) => void;
  /** Functional update, so uploads finishing one by one never overwrite each other or text typed meanwhile. */
  onImages: (update: (images: Images) => Images) => void;
  /** Bumped each time the drawer opens, to clear the last visit's failed uploads. */
  session: number;
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** The six frames with one of them replaced; frames keep their place, so a gap stays a gap. */
export const setAt = (list: Images, i: number, photo: Photo | null): Images => Array.from({ length: LIMITS.images }, (_, j) => (j === i ? photo : (list[j] ?? null)));

function read(file: File, onProgress: (loaded: number) => void): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (e) => onProgress(e.loaded);
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

/** Shrinks a photo to 960px on its longer side and re-encodes it (WebP, or JPEG where the browser can't write WebP). */
export async function toDataUrl(blob: Blob): Promise<string> {
  const bitmap = await createImageBitmap(blob);
  const k = Math.min(1, PHOTO_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(bitmap.width * k), height: Math.round(bitmap.height * k) });
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const webp = canvas.toDataURL("image/webp", 0.85);
  return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", 0.85);
}

/** The drawer's Images field: one tile per photo frame on the card (3 × 2), each uploaded, cropped, replaced or removed on its own. */
export function ImageUploads({ images, frames, onImages, onFrames, session }: Props) {
  const t = useText();
  const [pending, setPending] = useState<Record<number, Upload>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const [cropping, setCropping] = useState<number | null>(null);
  const removed = useRef(new Set<string>());

  const [seen, setSeen] = useState(session);
  if (session !== seen) {
    setSeen(session);
    setPending((p) => Object.fromEntries(Object.entries(p).filter(([, u]) => u.status === "progress")));
    setNotice(null);
  }

  const update = (i: number, u: Upload | null) =>
    setPending((p) => {
      const next = { ...p };
      if (u) next[i] = u;
      else delete next[i];
      return next;
    });
  const cancel = (i: number) => {
    const u = pending[i];
    if (u) removed.current.add(u.id);
    update(i, null);
  };

  async function process(i: number, u: Upload) {
    update(i, { ...u, status: "progress", loaded: 0, reason: undefined });
    try {
      const work = (async () => {
        const buffer = await read(u.file, (loaded) => !removed.current.has(u.id) && update(i, { ...u, loaded }));
        return toDataUrl(new Blob([buffer], { type: u.file.type }));
      })();
      const [src] = await Promise.all([work, wait(MIN_PROGRESS_MS)]);
      if (removed.current.has(u.id)) return; // cancelled while uploading
      update(i, null);
      onImages((list) => setAt(list, i, { src }));
      setCropping(i); // like GitHub: pick the crop straight after choosing the photo
    } catch {
      if (!removed.current.has(u.id)) {
        update(i, { ...u, status: "error" });
        setNotice(t.photoUnreadable(i + 1));
      }
    }
  }

  function addFile(i: number, file: File | undefined) {
    if (!file) return;
    const u: Upload = { id: crypto.randomUUID(), file, loaded: 0, status: "progress" };
    const reason = !IMAGE_TYPES.includes(file.type) ? t.wrongType : file.size > LIMITS.imageBytes ? t.tooLarge(MAX_MB) : null;
    setNotice(reason && `${t.photo(i + 1)}: ${reason}`);
    if (reason) update(i, { ...u, status: "error", reason });
    else process(i, u);
  }

  const onPick = (i: number) => (e: ChangeEvent<HTMLInputElement>) => (addFile(i, e.target.files?.[0]), (e.target.value = ""));
  const dropHandlers = (i: number) => ({
    onDragOver: (e: DragEvent) => (e.preventDefault(), setDragOver(i)),
    onDragLeave: () => setDragOver(null),
    onDrop: (e: DragEvent) => (e.preventDefault(), setDragOver(null), addFile(i, e.dataTransfer.files[0])),
  });

  const filled = images.slice(0, frames).filter(Boolean).length;
  const croppingPhoto = cropping === null ? null : (images[cropping] ?? null);

  return (
    <>
    <div className="aui-field">
      <span className="aui-label label-sm" id="layout-label">
        {t.layout}
      </span>
      {/* one mini card per frame count, drawn from the card's own layout */}
      <div className={styles.layouts} role="radiogroup" aria-labelledby="layout-label">
        {Array.from({ length: LIMITS.images }, (_, i) => i + 1).map((n) => (
          <label key={n} className={styles.layout} title={t.frameCount(n)}>
            <input type="radio" name="frames" className="aui-sr" checked={frames === n} onChange={() => onFrames(n)} aria-label={t.frameCount(n)} />
            <svg viewBox="0 0 1177 773" aria-hidden>
              <rect x="36" y="36" width="1105" height="701" rx="24" />
              {frameLayout(n, false).map((f, j) => (
                <rect key={j} x={f.left} y={f.top} width={f.size} height={f.size} rx={f.size * 0.08} />
              ))}
            </svg>
            <span className="label-xs">{n}</span>
          </label>
        ))}
      </div>
    </div>

    {/* the tiles follow the layout, so there are none until one is picked */}
    {frames > 0 && (
    <div className="aui-field">
      <span className="aui-label label-sm" id="images-label">
        {t.images}
      </span>
      <ul className={styles.grid} aria-labelledby="images-label" aria-describedby="images-hint">
        {Array.from({ length: frames }, (_, i) => {
          const photo = images[i];
          const u = pending[i];
          const label = t.photo(i + 1);
          return (
            <li key={i} className={styles.tile} data-state={u?.status ?? (photo ? "filled" : "empty")} data-drag={dragOver === i || undefined} {...(u ? {} : dropHandlers(i))}>
              {u?.status === "progress" ? (
                <>
                  <RiLoader2Fill className={`aui-icon ${styles.spinner}`} aria-hidden />
                  <div className={`aui-progress ${styles.progress}`} data-color="blue" role="progressbar" aria-label={t.uploading(label)} aria-valuenow={Math.round((u.loaded / u.file.size) * 100)} aria-valuemin={0} aria-valuemax={100}>
                    <div className="aui-progress__fill" style={{ width: `${Math.max((u.loaded / u.file.size) * 100, 4)}%` }} />
                  </div>
                  <button type="button" className={`aui-cbtn ${styles.corner}`} data-variant="white" data-size="lg" data-full-radius aria-label={t.cancelPhoto(label)} onClick={() => cancel(i)}>
                    <RiCloseLine className="aui-icon" />
                  </button>
                </>
              ) : u?.status === "error" ? (
                <>
                  <RiErrorWarningFill className={`aui-icon ${styles.errorIcon}`} aria-hidden />
                  <span className={`paragraph-xs ${styles.failed}`}>{t.failed}</span>
                  {!u.reason && (
                    <button type="button" className="aui-link" data-variant="error" data-size="md" data-underline onClick={() => process(i, u)}>
                      <span className="aui-link__text label-xs">{t.tryAgain}</span>
                    </button>
                  )}
                  <button type="button" className={`aui-cbtn ${styles.corner}`} data-variant="white" data-size="lg" data-full-radius aria-label={t.dismiss(label)} onClick={() => (cancel(i), setNotice(null))}>
                    <RiCloseLine className="aui-icon" />
                  </button>
                </>
              ) : photo ? (
                <>
                  <button type="button" className={styles.thumbButton} aria-label={t.cropPhoto(label)} onClick={() => setCropping(i)}>
                    <PhotoView photo={photo} alt="" className={styles.thumb} />
                  </button>
                  <div className={styles.actions}>
                    <button type="button" className="aui-cbtn" data-variant="white" data-size="lg" data-full-radius aria-label={t.cropPhoto(label)} title={t.crop} onClick={() => setCropping(i)}>
                      <RiCropLine className="aui-icon" />
                    </button>
                    <label className={`aui-cbtn ${styles.replace}`} data-variant="white" data-size="lg" data-full-radius title={t.replace}>
                      <input type="file" className="aui-sr" accept={IMAGE_TYPES.join(",")} aria-label={t.replacePhoto(label)} onChange={onPick(i)} />
                      <RiRefreshLine className="aui-icon" />
                    </label>
                    <button type="button" className="aui-cbtn" data-variant="white" data-size="lg" data-full-radius aria-label={t.removePhoto(label)} title={t.remove} onClick={() => onImages((list) => setAt(list, i, null))}>
                      <RiDeleteBinLine className="aui-icon" />
                    </button>
                  </div>
                </>
              ) : (
                <label className={styles.empty}>
                  <input type="file" className="aui-sr" accept={IMAGE_TYPES.join(",")} aria-label={t.addPhoto(label)} onChange={onPick(i)} />
                  {dragOver === i ? <RiImageEditLine className="aui-icon" /> : <RiAddLine className="aui-icon" />}
                  <span className="label-xs">{label}</span>
                </label>
              )}
            </li>
          );
        })}
      </ul>

      <p id="images-hint" className="aui-hint paragraph-xs" data-state={notice ? "error" : undefined} role={notice ? "alert" : undefined} style={{ margin: 0 }}>
        {notice ? <RiErrorWarningFill className="aui-icon" /> : <RiInformationFill className="aui-icon" />}
        {notice ?? t.imagesHint(filled, frames, MAX_MB)}
      </p>

      <CropDialog
        photo={croppingPhoto}
        onApply={(crop: Crop) => {
          const i = cropping!;
          onImages((list) => (list[i] ? setAt(list, i, { ...list[i]!, crop }) : list));
          setCropping(null);
        }}
        onClose={() => setCropping(null)}
      />
    </div>
    )}
    </>
  );
}
