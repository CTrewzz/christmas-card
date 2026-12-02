import { STAMPS } from "./stamps";
import { STICKER_MAX, STICKER_MIN, STICKERS } from "./stickers";

/** Card size in Figma units; everything on the card is laid out in these and scaled to fit the window. */
export const CARD_W = 1177;
export const CARD_H = 773;

/** The card's shape on screen. Portrait is the same card a quarter turn round, which fills a phone far better. */
export type Layout = { w: number; h: number };
export const LANDSCAPE: Layout = { w: CARD_W, h: CARD_H };
export const PORTRAIT: Layout = { w: CARD_H, h: CARD_W };

/** Stickers are saved in landscape units. On another layout each keeps its centre at the same share of the card's width and height. */
export function toLayout(s: PlacedSticker, l: Layout): PlacedSticker {
  return { ...s, x: (s.x + s.size / 2) * (l.w / CARD_W) - s.size / 2, y: (s.y + s.size / 2) * (l.h / CARD_H) - s.size / 2 };
}
export function fromLayout(s: PlacedSticker, l: Layout): PlacedSticker {
  return { ...s, x: Math.round((s.x + s.size / 2) * (CARD_W / l.w) - s.size / 2), y: Math.round((s.y + s.size / 2) * (CARD_H / l.h) - s.size / 2) };
}

/** Photo types the card takes. */
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export const LIMITS = { title: 60, wish: 600, name: 30, images: 6, imageBytes: 25 * 1024 * 1024, stickers: 60 } as const;

/** x/y are the sticker's top-left corner in card units. side "back" puts it on the photos; otherwise it's on the message.
 * rotation is clockwise degrees about its centre, -180 to 180; cards saved before it existed have none, which is 0. */
export type PlacedSticker = { id: string; sticker: string; x: number; y: number; size: number; side?: "back"; rotation?: number };
export type CardSide = "front" | "back";
export const sideOf = (s: PlacedSticker): CardSide => s.side ?? "front";

/** The square part of a photo shown in its frame, as fractions of the photo's width and height (so w × width = h × height). */
export type Crop = { x: number; y: number; w: number; h: number };
/** No crop shows the middle square, like object-fit: cover. */
export type Photo = { src: string; crop?: Crop };

/** Images are resized in the browser and kept as data URLs while editing; a shared card links to its own photo files instead.
 * images has one entry per photo frame, in order; null leaves that frame empty.
 * stamp names one of STAMPS for the cover's corner; null is no stamp yet.
 * frames is how many photo frames the back has (1–6), picked on the card or in the drawer; 0 is none picked yet.
 * Images past it are kept while editing but not shared. */
export type CardData = { title: string; wish: string; name: string; images: (Photo | null)[]; frames: number; stickers: PlacedSticker[]; stamp: string | null };

export const EMPTY_CARD: CardData = { title: "", wish: "", name: "", images: [], frames: 0, stickers: [], stamp: null };

export type TextField = "title" | "wish" | "name";
/** Required fields left empty; the drawer words the message in the visitor's language. */
export type FieldErrors = Partial<Record<TextField, true>>;

/** Required text a card still needs before it can be saved or shared. */
export function missingFields(card: CardData): FieldErrors {
  const errors: FieldErrors = {};
  for (const key of ["title", "wish", "name"] as const) if (!card[key].trim()) errors[key] = true;
  return errors;
}

// ~960px WebP/JPEG photos stay well under this; it stops one request from storing megabytes.
const MAX_IMAGE_CHARS = 1_200_000;
const IMAGE_URL = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/;
/** A shared card's photo, stored as its own file (lib/store.ts) and served by app/c/[id]/[photo]. */
const PHOTO_PATH = /^\/c\/[A-Za-z0-9_-]{12}\/[0-5]\.(webp|jpeg|png)$/;
const STICKER_NAMES = new Set(STICKERS.map((s) => s.name));
const STAMP_NAMES = new Set(STAMPS.map((s) => s.name));

const isText = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
const isNum = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

/** Validates a card from an untrusted source (the share API body, or a stored file). Returns the card or an error message. */
export function parseCard(input: unknown): CardData | string {
  if (!input || typeof input !== "object") return "The card is missing.";
  const c = input as Record<string, unknown>;
  if (!isText(c.title, LIMITS.title) || !isText(c.wish, LIMITS.wish) || !isText(c.name, LIMITS.name)) return "The card text is too long.";
  if (!Array.isArray(c.images) || c.images.length > LIMITS.images) return `A card can have up to ${LIMITS.images} images.`;
  const images: (Photo | null)[] = [];
  for (const img of c.images as unknown[]) {
    if (img === null) {
      images.push(null);
      continue;
    }
    // cards saved before frames and crops were a list of data URLs
    const p = (typeof img === "string" ? { src: img } : img) as Record<string, unknown> | null;
    if (!p || typeof p.src !== "string" || p.src.length > MAX_IMAGE_CHARS || !(IMAGE_URL.test(p.src) || PHOTO_PATH.test(p.src))) return "One of the images isn't a supported photo.";
    if (p.crop === undefined) {
      images.push({ src: p.src });
      continue;
    }
    const k = p.crop as Record<string, unknown> | null;
    if (!k || !isNum(k.x, 0, 1) || !isNum(k.y, 0, 1) || !isNum(k.w, 0.01, 1) || !isNum(k.h, 0.01, 1) || k.x + k.w > 1.001 || k.y + k.h > 1.001) return "One of the images has an unknown crop.";
    images.push({ src: p.src, crop: { x: k.x, y: k.y, w: k.w, h: k.h } });
  }
  if (!Array.isArray(c.stickers) || c.stickers.length > LIMITS.stickers) return `A card can have up to ${LIMITS.stickers} stickers.`;
  const stickers: PlacedSticker[] = [];
  for (const s of c.stickers as Record<string, unknown>[]) {
    if (!s || typeof s !== "object" || !isText(s.id, 40) || typeof s.sticker !== "string" || !STICKER_NAMES.has(s.sticker)) return "One of the stickers is unknown.";
    if (!isNum(s.size, STICKER_MIN, STICKER_MAX) || !isNum(s.x, -s.size, CARD_W) || !isNum(s.y, -s.size, CARD_H)) return "One of the stickers is off the card.";
    if (s.side !== undefined && s.side !== "back") return "One of the stickers is on an unknown side.";
    if (s.rotation !== undefined && !isNum(s.rotation, -180, 180)) return "One of the stickers has an unknown rotation.";
    stickers.push({ id: s.id, sticker: s.sticker, x: s.x, y: s.y, size: s.size, ...(s.side === "back" && { side: "back" as const }), ...(s.rotation ? { rotation: s.rotation } : {}) });
  }
  // cards saved before the stamp could be chosen all had the Santa one
  const stamp = c.stamp === undefined ? "Santa" : c.stamp;
  if (stamp !== null && (typeof stamp !== "string" || !STAMP_NAMES.has(stamp))) return "The stamp is unknown.";
  // cards saved before the layout could be chosen all had six frames
  const frames = c.frames === undefined ? LIMITS.images : c.frames;
  if (typeof frames !== "number" || !Number.isInteger(frames) || frames < 0 || frames > LIMITS.images) return "The photo layout is unknown.";
  return { title: c.title, wish: c.wish, name: c.name, images, frames, stickers, stamp };
}
