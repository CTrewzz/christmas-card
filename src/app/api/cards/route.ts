import { missingFields, parseCard } from "@/lib/card";
import { requestLang } from "@/lib/lang";
import { canStore, saveCard } from "@/lib/store";
import { TEXT } from "@/lib/text";

/** Saves a card and returns its share id. */
export async function POST(request: Request) {
  const t = TEXT[await requestLang()];
  const card = parseCard(await request.json().catch(() => null));
  if (typeof card === "string") return Response.json({ error: card }, { status: 400 });
  const missing = Object.keys(missingFields(card)) as (keyof typeof t.required)[];
  if (missing.length) return Response.json({ error: missing.map((k) => t.required[k]).join(" ") }, { status: 400 });
  if (!canStore()) {
    console.error("Sharing needs a Vercel Blob store connected to this project (BLOB_READ_WRITE_TOKEN is not set).");
    return Response.json({ error: t.notSetUp }, { status: 503 });
  }
  try {
    const id = await saveCard(card);
    // Vercel's per-deployment URLs sit behind a Vercel login; links must use the public production domain
    const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    return Response.json({ id, url: host ? `https://${host}/c/${id}` : undefined });
  } catch (error) {
    console.error("Saving card failed", error);
    return Response.json({ error: t.saveFailed }, { status: 500 });
  }
}
