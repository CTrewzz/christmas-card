import type { CardData } from "./card";

/** The card being made in this browser, so a refresh or a closed tab doesn't lose it.
 * IndexedDB, not localStorage: six photos as data URLs can pass localStorage's ~5 MB. */
export type Draft = { card: CardData; revealed: boolean; shared: { json: string; url: string } | null };

const STORE = "draft";
let db: Promise<IDBDatabase> | null = null;

function store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
  db ??= new Promise((resolve, reject) => {
    const req = indexedDB.open("christmas-card", 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return db.then((d) => d.transaction(STORE, mode).objectStore(STORE));
}

const done = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

/** Whatever was saved last, unchecked: it may come from an older version of the app. Undefined when there's none or storage is blocked. */
export const loadDraft = (): Promise<Partial<Draft> | undefined> =>
  store("readonly")
    .then((s) => done(s.get("current")))
    .catch(() => undefined);

export const saveDraft = (draft: Draft) =>
  store("readwrite")
    .then((s) => done(s.put(draft, "current")))
    .catch((e) => console.warn("Couldn't keep the card in this browser", e));
