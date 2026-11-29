import { missingFields, parseCard } from "@/lib/card";
import { saveCard } from "@/lib/store";

/** Saves a card and returns its share id. */
export async function POST(request: Request) {
  const card = parseCard(await request.json().catch(() => null));
  if (typeof card === "string") return Response.json({ error: card }, { status: 400 });
  const missing = Object.values(missingFields(card));
  if (missing.length) return Response.json({ error: missing.join(" ") }, { status: 400 });
  try {
    return Response.json({ id: await saveCard(card) });
  } catch (error) {
    console.error("Saving card failed", error);
    return Response.json({ error: "Your card couldn't be saved. Try again." }, { status: 500 });
  }
}
