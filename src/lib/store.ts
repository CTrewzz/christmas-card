import { get, put } from "@vercel/blob";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { cacheLife } from "next/cache";
import { parseCard, type CardData } from "./card";

const ID = /^[A-Za-z0-9_-]{12}$/;

// shortcut: without a Blob token, cards are written to .cards/ on local disk. That only works in `next dev`;
// on Vercel, connect a Blob store to the project so BLOB_READ_WRITE_TOKEN is set.
const blobConfigured = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
const LOCAL_DIR = path.join(process.cwd(), ".cards");

/** Whether cards can be saved here: a Blob store, or the local folder outside Vercel (whose disk is read-only). */
export const canStore = () => blobConfigured() || !process.env.VERCEL;

/** Stores a validated card and returns its share id. */
export async function saveCard(card: CardData): Promise<string> {
  const id = randomBytes(9).toString("base64url");
  const body = JSON.stringify(card);
  if (blobConfigured()) {
    await put(`cards/${id}.json`, body, { access: "private", contentType: "application/json", addRandomSuffix: false });
  } else {
    await mkdir(LOCAL_DIR, { recursive: true });
    await writeFile(path.join(LOCAL_DIR, `${id}.json`), body);
  }
  return id;
}

/** Loads a shared card, or null when the id is malformed or unknown. A shared card never changes, so it is cached for good. */
export async function loadCard(id: string): Promise<CardData | null> {
  "use cache";
  cacheLife("max");
  if (!ID.test(id)) return null;
  let raw: string | null;
  if (blobConfigured()) {
    const res = await get(`cards/${id}.json`, { access: "private" });
    raw = res?.statusCode === 200 ? await new Response(res.stream).text() : null;
  } else {
    raw = await readFile(path.join(LOCAL_DIR, `${id}.json`), "utf8").catch(() => null);
  }
  if (!raw) return null;
  const card = parseCard(JSON.parse(raw));
  return typeof card === "string" ? null : card;
}
