/** Ids of cards shared from this browser, so opening your own link shows the card without inviting you to create one. */
const KEY = "christmas-card:mine";

const read = (): string[] => {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return []; // storage blocked or corrupted: treat every card as someone else's
  }
};

export function rememberMine(id: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify([...read().filter((x) => x !== id), id].slice(-200)));
  } catch {} // storage blocked: the sender just sees the invitation on their own card
}

export const isMine = (id: string) => read().includes(id);
