import { missingFields, parseCard } from "@/lib/card";
import { canStore, saveCard } from "@/lib/store";

/** Saves a card and returns its share id. */
export async function POST(request: Request) {
  const card = parseCard(await request.json().catch(() => null));
  if (typeof card === "string") return Response.json({ error: card }, { status: 400 });
  const missing = Object.values(missingFields(card));
  if (missing.length) return Response.json({ error: missing.join(" ") }, { status: 400 });
  if (!canStore()) {
    console.error("Sharing needs a Vercel Blob store connected to this project (BLOB_READ_WRITE_TOKEN is not set).");
    return Response.json({ error: "Sharing isn't set up on this site yet." }, { status: 503 });
  }
  try {
    const id = await saveCard(card);
    // Vercel's per-deployment URLs sit behind a Vercel login; links must use the public production domain
    const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    return Response.json({ id, url: host ? `https://${host}/c/${id}` : undefined });
  } catch (error) {
    console.error("Saving card failed", error);
    return Response.json({ error: "Your card couldn't be saved. Try again." }, { status: 500 });
  }
}
