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

export const LIMITS = { title: 60, wish: 300, name: 30, images: 6, imageBytes: 25 * 1024 * 1024, stickers: 60 } as const;

/** x/y are the sticker's top-left corner in card units. side "back" puts it on the photos; otherwise it's on the message. */
export type PlacedSticker = { id: string; sticker: string; x: number; y: number; size: number; side?: "back" };
export type CardSide = "front" | "back";
export const sideOf = (s: PlacedSticker): CardSide => s.side ?? "front";

/** Images are resized in the browser and kept as data URLs, so a whole card is one small JSON document. */
export type CardData = { title: string; wish: string; name: string; images: string[]; stickers: PlacedSticker[] };

export const EMPTY_CARD: CardData = { title: "", wish: "", name: "", images: [], stickers: [] };

export type TextField = "title" | "wish" | "name";
export type FieldErrors = Partial<Record<TextField, string>>;

const REQUIRED: Record<TextField, string> = { title: "Add a title.", wish: "Write your wish.", name: "Add your name." };

/** Required text a card still needs before it can be saved or shared. */
export function missingFields(card: CardData): FieldErrors {
  const errors: FieldErrors = {};
  for (const key of Object.keys(REQUIRED) as TextField[]) if (!card[key].trim()) errors[key] = REQUIRED[key];
  return errors;
}

// ~960px WebP/JPEG photos stay well under this; it stops one request from storing megabytes.
const MAX_IMAGE_CHARS = 1_200_000;
const IMAGE_URL = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/;
const STICKER_NAMES = new Set(STICKERS.map((s) => s.name));

const isText = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
const isNum = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

/** Validates a card from an untrusted source (the share API body, or a stored file). Returns the card or an error message. */
export function parseCard(input: unknown): CardData | string {
  if (!input || typeof input !== "object") return "The card is missing.";
  const c = input as Record<string, unknown>;
  if (!isText(c.title, LIMITS.title) || !isText(c.wish, LIMITS.wish) || !isText(c.name, LIMITS.name)) return "The card text is too long.";
  if (!Array.isArray(c.images) || c.images.length > LIMITS.images) return `A card can have up to ${LIMITS.images} images.`;
  if (!c.images.every((url) => typeof url === "string" && url.length <= MAX_IMAGE_CHARS && IMAGE_URL.test(url))) return "One of the images isn't a supported photo.";
  if (!Array.isArray(c.stickers) || c.stickers.length > LIMITS.stickers) return `A card can have up to ${LIMITS.stickers} stickers.`;
  const stickers: PlacedSticker[] = [];
  for (const s of c.stickers as Record<string, unknown>[]) {
    if (!s || typeof s !== "object" || !isText(s.id, 40) || typeof s.sticker !== "string" || !STICKER_NAMES.has(s.sticker)) return "One of the stickers is unknown.";
    if (!isNum(s.size, STICKER_MIN, STICKER_MAX) || !isNum(s.x, -s.size, CARD_W) || !isNum(s.y, -s.size, CARD_H)) return "One of the stickers is off the card.";
    if (s.side !== undefined && s.side !== "back") return "One of the stickers is on an unknown side.";
    stickers.push({ id: s.id, sticker: s.sticker, x: s.x, y: s.y, size: s.size, ...(s.side === "back" && { side: "back" as const }) });
  }
  return { title: c.title, wish: c.wish, name: c.name, images: c.images as string[], stickers };
}
