import type { Layout } from "./card";

/** Post stamps for the top-right corner of the cover, from the Figma "Christmas Card" page (488px PNGs).
 * A card saves its stamp by name, so renaming one drops it from shared cards. */
export const STAMPS = [
  { name: "Santa", src: "/card/post-stamp.png" },
  ...["Reindeer", "Snowman", "Christmas tree", "Gingerbread man", "Penguin", "Polar bear", "Elf", "Wreath", "Candy canes", "Sleigh"].map((name) => ({
    name,
    src: `/stamps/${name.toLowerCase().replaceAll(" ", "-")}.png`,
  })),
];

/** The wheel shows one page at a time; its centre button moves to the next page. */
export const STAMP_PAGES = [0, 6].map((start, i, all) => STAMPS.slice(start, all[i + 1]).map((_, j) => start + j));

export const stampSrc = (name: string) => STAMPS.find((s) => s.name === name)?.src;

/** Figma Cover "PostStamp": 122 units square, 73 from the right and 73.5 from the top (Card.module.css .stamp). */
export const STAMP_SIZE = 122;
/** next/image width the stamp is loaded at: sharp at the card's largest scale on a Retina screen. The drag ghost loads the same file. */
export const STAMP_ART = 160;
export const stampCentre = ({ w }: Layout) => ({ x: w - 73 - STAMP_SIZE / 2, y: 73.5 + STAMP_SIZE / 2 });
/** A stamp let go within this many card units of its spot's centre snaps into it. */
export const STAMP_SNAP = 260;
