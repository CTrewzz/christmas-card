import { headers } from "next/headers";
import { langFor, type Lang } from "./text";

/** The visitor's language from their IP's country, which Vercel adds to every request. Locally there is none, so Bulgarian. */
export async function requestLang(): Promise<Lang> {
  return langFor((await headers()).get("x-vercel-ip-country"));
}
