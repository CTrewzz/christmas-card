import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SharedCard } from "@/components/SharedCard";
import { loadCard } from "@/lib/store";

// The whole page is the card, so there is no shell worth streaming first: render it once the card has loaded.
export const instant = false;

export async function generateMetadata({ params }: PageProps<"/c/[id]">): Promise<Metadata> {
  const card = await loadCard((await params).id);
  return card ? { title: card.title, description: `A Christmas card from ${card.name}.` } : {};
}

export default async function SharedCardPage({ params }: PageProps<"/c/[id]">) {
  const { id } = await params;
  const card = await loadCard(id);
  if (!card) notFound();
  return <SharedCard id={id} card={card} />;
}
