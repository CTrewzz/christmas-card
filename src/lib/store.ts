import { get, put } from "@vercel/blob";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { cacheLife } from "next/cache";
import { parseCard, type CardData } from "./card";

const ID = /^[A-Za-z0-9_-]{12}$/;
/** A shared card's photo file: its frame and format, as in /c/<id>/0.webp. */
const PHOTO = /^[0-5]\.(webp|jpeg|png)$/;

// shortcut: without a Blob token, cards are written to .cards/ on local disk. That only works in `next dev`;
// on Vercel, connect a Blob store to the project so BLOB_READ_WRITE_TOKEN is set.
const blobConfigured = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
const LOCAL_DIR = path.join(process.cwd(), ".cards");

/** Whether cards can be saved here: a Blob store, or the local folder outside Vercel (whose disk is read-only). */
export const canStore = () => blobConfigured() || !process.env.VERCEL;

async function write(name: string, body: string | Buffer, contentType: string) {
  if (blobConfigured()) return void (await put(`cards/${name}`, body, { access: "private", contentType, addRandomSuffix: false }));
  const file = path.join(LOCAL_DIR, name);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
}

async function read(name: string): Promise<Uint8Array | null> {
  if (!blobConfigured()) return readFile(path.join(LOCAL_DIR, name)).catch(() => null);
  const res = await get(`cards/${name}`, { access: "private" });
  return res?.statusCode === 200 ? new Uint8Array(await new Response(res.stream).arrayBuffer()) : null;
}

/** Stores a validated card and returns its share id. Each photo becomes a file of its own, linked from the card:
 * inlined, they made a shared card's page ~2 MB (every photo three times over) before it could show at all. */
export async function saveCard(card: CardData): Promise<string> {
  const id = randomBytes(9).toString("base64url");
  const images = await Promise.all(
    card.images.map(async (photo, i) => {
      const data = photo?.src.match(/^data:image\/(webp|jpeg|png);base64,(.+)$/);
      if (!data) return photo;
      const name = `${i}.${data[1]}`;
      await write(`${id}/${name}`, Buffer.from(data[2], "base64"), `image/${data[1]}`);
      return { ...photo, src: `/c/${id}/${name}` };
    }),
  );
  // the card last, so its link never works before its photos do
  await write(`${id}.json`, JSON.stringify({ ...card, images }), "application/json");
  return id;
}

/** Loads a shared card, or null when the id is malformed or unknown. A shared card never changes, so it is cached for good. */
export async function loadCard(id: string): Promise<CardData | null> {
  "use cache";
  cacheLife("max");
  if (!ID.test(id)) return null;
  const raw = await read(`${id}.json`);
  if (!raw) return null;
  const card = parseCard(JSON.parse(new TextDecoder().decode(raw)));
  return typeof card === "string" ? null : card;
}

/** One of a shared card's photo files, or null when the name is malformed or unknown. */
export async function loadPhoto(id: string, photo: string): Promise<Uint8Array | null> {
  return ID.test(id) && PHOTO.test(photo) ? read(`${id}/${photo}`) : null;
}
