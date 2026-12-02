import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SharedCard } from "@/components/SharedCard";
import { requestLang } from "@/lib/lang";
import { loadCard } from "@/lib/store";
import { TEXT } from "@/lib/text";

// The whole page is the card, so there is no shell worth streaming first: render it once the card has loaded.
export const instant = false;

export async function generateMetadata({ params }: PageProps<"/c/[id]">): Promise<Metadata> {
  const card = await loadCard((await params).id);
  // cards are private to whoever has the link: keep them out of search results even if a link gets posted publicly
  const robots = { index: false, follow: false };
  return card ? { title: card.title, description: TEXT[await requestLang()].cardFrom(card.name), robots } : { robots };
}

export default async function SharedCardPage({ params }: PageProps<"/c/[id]">) {
  const { id } = await params;
  const card = await loadCard(id);
  if (!card) notFound();
  return <SharedCard id={id} card={card} />;
}
