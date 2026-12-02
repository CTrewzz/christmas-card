/** Sticker artwork exported from the Figma "Christmas Card" page (public/stickers, 384px PNGs).
 * Placed stickers are saved by name, so renaming one drops it from shared cards. */
export const STICKERS = [
  "Merry Xmas",
  "Santa",
  "Lucky cat",
  "Gift",
  "Jingle vibes",
  "Gingerbread man",
  "Pixel heart",
  "Candy cone",
  "Reindeer",
  "Let it snow",
  "Christmas tree",
  "Snowman",
  "Ho ho ho",
  "Stocking",
  "Snowman in a top hat",
  "Smiling tree",
  "Penguin",
  "Candy cane",
  "Ornament",
  "Ho ho ho bubble",
  "Hot cocoa",
  "Snowflake",
  "Stocking with gifts",
  "Jingle bells",
  "Elf",
  "Polar bear",
  "Mistletoe",
  "Gingerbread house",
  "Happy holidays",
  "Wreath",
  "Sleigh",
  "Nutcracker",
  "Snow globe",
  "Christmas pudding",
  "Mittens",
  "Fox",
  "Gold star",
  "Milk and cookies",
  "Robin",
  "Christmas jumper",
  "Angel",
  "Joy",
].map((name, i) => ({ name, src: `/stickers/${String(i + 1).padStart(2, "0")}.png` }));

/** The wheel shows one page at a time; its centre button moves to the next page. */
export const STICKER_PAGES = [0, 8, 15, 22, 29, 36].map((start, i, all) => STICKERS.slice(start, all[i + 1]).map((_, j) => start + j));

/** Placed sticker size, in card units (the card is 1177 × 773, or 773 × 1177 in portrait). */
export const STICKER_SIZE = 96;
export const STICKER_MIN = 48;
export const STICKER_MAX = 192;
/** next/image width a placed sticker is loaded at. The drag ghost loads the same file, so a dropped sticker shows at once. */
export const STICKER_ART = 240;
