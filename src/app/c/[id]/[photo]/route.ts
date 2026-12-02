import { loadPhoto } from "@/lib/store";

/** A shared card's photo (saved as its own file by lib/store.ts). It never changes, so browsers and the CDN keep it. */
export async function GET(_request: Request, ctx: RouteContext<"/c/[id]/[photo]">) {
  const { id, photo } = await ctx.params;
  const bytes = await loadPhoto(id, photo);
  if (!bytes) return new Response(null, { status: 404 });
  return new Response(bytes as Uint8Array<ArrayBuffer>, {
    headers: {
      "Content-Type": `image/${photo.split(".")[1]}`,
      "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
      "X-Robots-Tag": "noindex", // private to whoever has the link, like the card's page
    },
  });
}
