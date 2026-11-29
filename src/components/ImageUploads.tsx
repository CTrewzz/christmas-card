"use client";

import { RiCheckboxCircleFill, RiCloseLine, RiDeleteBinLine, RiErrorWarningFill, RiInformationFill, RiLoader2Fill, RiUploadCloud2Line } from "@remixicon/react";
import { useRef, useState, type DragEvent } from "react";
import { LIMITS } from "@/lib/card";
import styles from "./ImageUploads.module.css";

const TYPES = ["image/jpeg", "image/png", "image/webp"];
const PHOTO_MAX_SIDE = 960;
/** Local files load in milliseconds; keep the progress card up long enough to be seen. */
const MIN_PROGRESS_MS = 700;
/** Phone photos are often 5–15 MB; they're shrunk to 960px in the browser, so only the original's size is limited. */
const MAX_MB = LIMITS.imageBytes / 1024 / 1024;

type Upload = { id: string; file: File; loaded: number; status: "progress" | "error"; reason?: string };

type Props = {
  images: string[];
  /** Functional update, so images finishing one by one never overwrite each other or text typed meanwhile. */
  onImages: (update: (images: string[]) => string[]) => void;
  /** Bumped each time the drawer opens, to clear the last visit's failed uploads. */
  session: number;
};

const formatSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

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
async function toDataUrl(blob: Blob): Promise<string> {
  const bitmap = await createImageBitmap(blob);
  const k = Math.min(1, PHOTO_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(bitmap.width * k), height: Math.round(bitmap.height * k) });
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const webp = canvas.toDataURL("image/webp", 0.85);
  return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", 0.85);
}

/** The drawer's Images field: drop zone plus Align UI "File Upload Cards" for each image, uploading, done or failed. */
export function ImageUploads({ images, onImages, session }: Props) {
  const [pending, setPending] = useState<Upload[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  // name and size of each finished image (by its data URL), for its card
  const [files, setFiles] = useState<Record<string, { name: string; size: number }>>({});
  const removed = useRef(new Set<string>());

  const [seen, setSeen] = useState(session);
  if (session !== seen) {
    setSeen(session);
    setPending((list) => list.filter((u) => u.status === "progress"));
    setNotice(null);
  }

  const update = (id: string, patch: Partial<Upload>) => setPending((list) => list.map((u) => (u.id === id ? { ...u, ...patch } : u)));
  const drop = (id: string) => {
    removed.current.add(id);
    setPending((list) => list.filter((u) => u.id !== id));
  };

  async function process(u: Upload) {
    update(u.id, { status: "progress", loaded: 0, reason: undefined });
    try {
      const work = (async () => {
        const buffer = await read(u.file, (loaded) => update(u.id, { loaded }));
        const url = await toDataUrl(new Blob([buffer], { type: u.file.type }));
        update(u.id, { loaded: u.file.size });
        return url;
      })();
      const [url] = await Promise.all([work, wait(MIN_PROGRESS_MS)]);
      if (removed.current.has(u.id)) return; // cancelled while uploading
      setFiles((f) => ({ ...f, [url]: { name: u.file.name, size: u.file.size } }));
      setPending((list) => list.filter((x) => x.id !== u.id));
      onImages((list) => (list.length < LIMITS.images ? [...list, url] : list));
    } catch {
      if (!removed.current.has(u.id)) update(u.id, { status: "error", reason: undefined });
    }
  }

  function addFiles(list: File[]) {
    let room = LIMITS.images - images.length - pending.filter((u) => u.status === "progress").length;
    let skipped = 0;
    const added: Upload[] = [];
    for (const file of list) {
      const u: Upload = { id: crypto.randomUUID(), file, loaded: 0, status: "progress" };
      if (!TYPES.includes(file.type)) added.push({ ...u, status: "error", reason: "Only JPEG, PNG and WebP images." });
      else if (file.size > LIMITS.imageBytes) added.push({ ...u, status: "error", reason: `Larger than ${MAX_MB} MB.` });
      else if (room > 0) {
        added.push(u);
        room--;
      } else skipped++;
    }
    setNotice(skipped ? `You can add up to ${LIMITS.images} images, so ${skipped} ${skipped === 1 ? "was" : "were"} left out.` : null);
    setPending((p) => [...p, ...added]);
    added.filter((u) => u.status === "progress").forEach(process);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    addFiles([...e.dataTransfer.files]);
  }

  const full = images.length + pending.filter((u) => u.status === "progress").length >= LIMITS.images;

  return (
    <div className="aui-field">
      <span className="aui-label label-sm" id="images-label">
        Images
      </span>
      {!full && (
        <label
          className="aui-dropzone"
          data-drag={dragging || undefined}
          onDragOver={(e) => (e.preventDefault(), setDragging(true))}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <input
            type="file"
            className="aui-sr"
            accept={TYPES.join(",")}
            multiple
            aria-labelledby="images-label"
            aria-describedby="images-hint"
            onChange={(e) => (addFiles([...(e.target.files ?? [])]), (e.target.value = ""))}
          />
          <RiUploadCloud2Line className="aui-icon" />
          <span className="aui-dropzone__text">
            <span className="label-sm">Choose a file or drag &amp; drop it here.</span>
            <span className="aui-dropzone__hint paragraph-xs">JPEG, PNG, WebP formats, up to {MAX_MB} MB.</span>
          </span>
          <span className="aui-btn" data-type="neutral" data-variant="stroke" data-size="xs" aria-hidden>
            <span className="aui-btn__text label-sm">Browse File</span>
          </span>
        </label>
      )}

      {(images.length > 0 || pending.length > 0) && (
        <ul className={styles.list} aria-label="Uploaded images" aria-live="polite">
          {images.map((url, i) => {
            const f = files[url];
            return (
              <FileCard
                key={`${i}-${url.length}`}
                state="success"
                name={f?.name ?? `Photo ${i + 1}`}
                size={f?.size ?? Math.round(((url.length - url.indexOf(",") - 1) * 3) / 4)}
                onRemove={() => onImages((list) => list.filter((_, j) => j !== i))}
              />
            );
          })}
          {pending.map((u) => (
            <FileCard
              key={u.id}
              state={u.status}
              name={u.file.name}
              size={u.file.size}
              loaded={u.loaded}
              reason={u.reason}
              onRetry={u.status === "error" && !u.reason ? () => process(u) : undefined}
              onRemove={() => drop(u.id)}
            />
          ))}
        </ul>
      )}

      <p id="images-hint" className="aui-hint paragraph-xs" data-state={notice ? "error" : undefined} role={notice ? "alert" : undefined} style={{ margin: 0 }}>
        {notice ? <RiErrorWarningFill className="aui-icon" /> : <RiInformationFill className="aui-icon" />}
        {notice ?? `${images.length} of ${LIMITS.images} images added. They show when the card is opened.`}
      </p>
    </div>
  );
}

type CardProps = {
  state: "progress" | "success" | "error";
  name: string;
  size: number;
  loaded?: number;
  /** Why a file was refused; such a card has no Try Again. */
  reason?: string;
  onRetry?: () => void;
  onRemove: () => void;
};

/** Align UI File Upload Cards [1.1]: In Progress, Success and Error. */
function FileCard({ state, name, size, loaded = 0, reason, onRetry, onRemove }: CardProps) {
  const percent = Math.round((Math.min(loaded, size) / size) * 100);
  return (
    <li className={`aui-file-card ${styles.card}`} data-state={state}>
      <div className="aui-file-card__row">
        <span className="aui-file-icon" data-color="red" data-size="md">
          <svg viewBox="0 0 32 40" aria-hidden>
            <path d="M6 .75h14.2c.6 0 1.2.24 1.6.66l8.8 8.8c.42.42.66 1 .66 1.6V34A5.25 5.25 0 0 1 26 39.25H6A5.25 5.25 0 0 1 .75 34V6A5.25 5.25 0 0 1 6 .75Z" />
            <path d="M20 .75V8a4 4 0 0 0 4 4h7.25" fill="none" />
          </svg>
          <span className="aui-file-icon__tag">IMG</span>
        </span>
        <div className="aui-file-card__text">
          <span className={`label-sm ${styles.name}`} title={name}>
            {name}
          </span>
          <span className="aui-file-card__meta paragraph-xs">
            <span>{state === "progress" ? `${formatSize(loaded)} of ${formatSize(size)}` : formatSize(size)}</span>
            <span aria-hidden>∙</span>
            {state === "progress" && <RiLoader2Fill className={`aui-icon ${styles.spinner}`} />}
            {state === "success" && <RiCheckboxCircleFill className="aui-icon" />}
            {state === "error" && <RiErrorWarningFill className="aui-icon" />}
            <span className={state === "error" ? styles.failed : styles.status}>{state === "progress" ? "Uploading..." : state === "success" ? "Completed" : "Failed"}</span>
          </span>
          {state === "error" &&
            (onRetry ? (
              <button type="button" className={`aui-link ${styles.retry}`} data-variant="error" data-size="md" data-underline onClick={onRetry}>
                <span className="aui-link__text label-sm">Try Again</span>
              </button>
            ) : (
              reason && <span className={`paragraph-xs ${styles.failed}`}>{reason}</span>
            ))}
        </div>
        <button type="button" className="aui-cbtn" data-variant="ghost" data-size="lg" aria-label={`${state === "progress" ? "Cancel" : "Remove"} ${name}`} onClick={onRemove}>
          {state === "progress" ? <RiCloseLine className="aui-icon" /> : <RiDeleteBinLine className="aui-icon" />}
        </button>
      </div>
      {state === "progress" && (
        <div className="aui-progress" data-color="blue" role="progressbar" aria-label={`Uploading ${name}`} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
          <div className="aui-progress__fill" style={{ width: `${Math.max(percent, 4)}%` }} />
        </div>
      )}
    </li>
  );
}
