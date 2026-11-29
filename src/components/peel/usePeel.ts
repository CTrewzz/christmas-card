"use client";

import { createContext, destroyContext, domToCanvas, type Context } from "modern-screenshot";
import { useEffect, useEffectEvent, useRef, useState, type PointerEvent, type RefObject } from "react";
import { CARD_H, CARD_W } from "@/lib/card";
import { gsap, reducedMotion } from "../motion";
import { PageCurl } from "./PageCurl";

/** closed: the front DOM shows. peeling: the WebGL canvas draws the curling front. open: the photos show. */
export type PeelPhase = "closed" | "peeling" | "open";

/** Padding around the card in the front snapshot, so its scalloped shadow and edge stickers are included (card units). */
export const PEEL_PAD = 16;
/** A drag has to start this close to the card's edge (card units), like grabbing the paper. */
const EDGE_BAND = 64;
/** Let go past this much of the card peeled and it stays open; less springs back. */
const OPEN_AT = 0.4;
/** Largest roll radius (card units): a soft, wide curl like the reference. */
const R_MAX = 42;
/** Longest side of the front snapshot, in pixels. A full Retina-size copy (3000+ px) costs over 100 MB of GPU memory
 * once uploaded; the flap is only on screen for a second, so a slightly softer copy is not noticeable. */
const TEXTURE_MAX = 2048;
/** Timings in seconds: the flap trails the pointer a little, and lets go slowly. */
const TIME = { follow: 0.28, springBack: 0.8, releaseOpen: 0.9, open: 1.3, close: 1.0 };
const CORNERS = [[0, 0], [CARD_W, 0], [0, CARD_H], [CARD_W, CARD_H]] as const;
/** Click or button: peel from the top-right corner toward the bottom left. */
const AUTO = { o: { x: CARD_W - 4, y: 4 }, n: { x: 0.78, y: -0.63 } };

type Vec = { x: number; y: number };
type Pull = { o: Vec; n: Vec; d: number };

const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y;
const unit = (v: Vec) => {
  const l = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / l, y: v.y / l };
};
const radius = (d: number) => Math.min(R_MAX, Math.max(0.5, d * 0.2));
/** Axis offset that puts the grabbed point o under the pointer, d away along -n. */
const axis = ({ o, n, d }: Pull) => dot(o, n) - (d + Math.PI * radius(d)) / 2;
const extent = (n: Vec) => CORNERS.map(([x, y]) => x * n.x + y * n.y);
/** Share of the card that has lifted, 0 to 1. */
const peeled = (p: Pull) => {
  const c = extent(p.n);
  const max = Math.max(...c), min = Math.min(...c);
  return Math.min(1, Math.max(0, (max - axis(p)) / (max - min)));
};
/** Where the paper was grabbed: the fold leans toward `base` (the grabbed edge's outward normal, or a corner's diagonal),
 * held firmly mid-edge (large k) and loosely at a corner (small k), so a wobbly hand doesn't swing the fold wildly. */
type Grab = { o: Vec; base: Vec; k: number };
function grabAt(o: Vec): Grab {
  const sx = o.x < CARD_W / 2 ? -1 : 1, sy = o.y < CARD_H / 2 ? -1 : 1;
  const dx = Math.min(o.x, CARD_W - o.x), dy = Math.min(o.y, CARD_H - o.y);
  const onSide = dx < dy; // nearest edge is the left or right one
  const edge = onSide ? { x: sx, y: 0 } : { x: 0, y: sy };
  // 1 within ~140 units of a corner, fading to 0 by ~360: corners peel freely, the middle of an edge folds straight
  const c = 1 - Math.min(1, Math.max(0, ((onSide ? dy : dx) - 140) / 220));
  const corner = unit({ x: sx, y: sy });
  return { o, base: unit({ x: edge.x + (corner.x - edge.x) * c, y: edge.y + (corner.y - edge.y) * c }), k: 260 - 200 * c };
}
/** The pull for a pointer at p: steadied direction, and only the distance pulled away from the grabbed edge counts. */
function pullTo({ o, base, k }: Grab, p: Vec): Pull {
  let r = { x: o.x - p.x, y: o.y - p.y };
  const back = dot(r, base);
  if (back < 0) r = { x: r.x - base.x * back, y: r.y - base.y * back }; // pushing outward never peels the far side
  const n = unit({ x: r.x + base.x * k, y: r.y + base.y * k });
  return { o, n, d: Math.max(0, dot({ x: o.x - p.x, y: o.y - p.y }, n)) };
}

/** Pull length at which the whole sheet has just lifted off the card (its axis past the far corner).
 * Going further only moves the paper around out of sight, which made opening and closing feel slow. */
const fullPull = ({ o, n }: Pull) => 2 * (dot(o, n) - Math.min(...extent(n))) + 2 * PEEL_PAD - Math.PI * R_MAX;

type Options = {
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  /** False turns off dragging (a shared card with no photos). */
  enabled: boolean;
  scale: number;
  stageRef: RefObject<HTMLDivElement | null>;
  frontRef: RefObject<HTMLDivElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  /** Changes whenever the front's content does, so the snapshot is retaken. */
  contentKey: unknown;
};

export function usePeel({ open, onOpenChange, enabled, scale, stageRef, frontRef, canvasRef, contentKey }: Options) {
  const [phase, setPhase] = useState<PeelPhase>(open ? "open" : "closed");
  const settled = useRef(open); // where the card is, or is animating to
  const pull = useRef<Pull>({ ...AUTO, d: 0 });
  const curl = useRef<PageCurl | null | undefined>(undefined);
  const tween = useRef<gsap.core.Tween | null>(null);
  /** cur is the smoothed pointer the flap follows; ready once the snapshot is in. */
  const drag = useRef<{ start: Vec; grab: Grab; cur: Vec; live: boolean; ready: boolean; follow?: gsap.core.Tween } | null>(null);
  const suppressClick = useRef(false);

  // --- snapshot of the front, retaken (when idle) after its content changes
  const snap = useRef<{ content: unknown; scale: number; ready: Promise<boolean> } | null>(null);
  const hasTexture = useRef(false); // some snapshot, possibly an older one, is already on the GPU
  // One capture context per card scale: it keeps fetched fonts and sticker images between snapshots
  // instead of downloading and embedding them again every time.
  const capture = useRef<{ scale: number; context: Promise<Context<HTMLDivElement>> } | null>(null);
  function captureContext(front: HTMLDivElement) {
    // pixels per card unit in the snapshot: the screen's, capped by TEXTURE_MAX
    const px = Math.min(scale * (devicePixelRatio || 1), TEXTURE_MAX / (CARD_W + 2 * PEEL_PAD));
    if (capture.current?.scale !== px) {
      void capture.current?.context.then(destroyContext);
      capture.current = {
        scale: px,
        context: createContext(front, {
          // layout size, not getBoundingClientRect(), which includes the card's fit-to-window scale
          width: CARD_W + 2 * PEEL_PAD,
          height: CARD_H + 2 * PEEL_PAD,
          scale: px,
          backgroundColor: null,
          style: { visibility: "visible" },
          filter: (node) => !(node instanceof Element && node.hasAttribute("data-peel-ignore")),
          timeout: 4000, // an image that never loads must not hold the peel for the default 30s
          autoDestruct: false,
        }),
      };
    }
    return capture.current.context;
  }
  useEffect(() => () => void capture.current?.context.then(destroyContext), []);
  // captures share that context, so they run one after another
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  function snapshot(): Promise<boolean> {
    const cached = snap.current;
    if (cached && cached.content === contentKey && cached.scale === scale) return cached.ready;
    const entry = { content: contentKey, scale, ready: Promise.resolve(false) };
    entry.ready = (async () => {
      const front = frontRef.current;
      const renderer = getCurl();
      if (!front || !renderer || !scale) return false;
      const run = queue.current.then(async () => domToCanvas(await captureContext(front)));
      queue.current = run.catch(() => {});
      const canvas = await run;
      // a capture that came back empty (the card's middle should be solid paper) must not replace a good one
      const k = canvas.width / (CARD_W + 2 * PEEL_PAD);
      let middle = 255;
      try {
        middle = canvas.getContext("2d")?.getImageData(Math.round((PEEL_PAD + CARD_W / 2) * k), Math.round((PEEL_PAD + CARD_H / 2) * k), 1, 1).data[3] ?? 0;
      } catch {} // a browser that won't let us read the capture back: skip the check rather than every snapshot
      if (middle < 200) {
        console.warn("Card snapshot came back blank; keeping the previous one");
        if (snap.current === entry) snap.current = null; // try again next time
        return hasTexture.current;
      }
      if (snap.current !== entry) return hasTexture.current; // a newer snapshot was started; don't overwrite it
      renderer.setTexture(canvas, CARD_W + 2 * PEEL_PAD, CARD_H + 2 * PEEL_PAD, PEEL_PAD);
      hasTexture.current = true;
      return true;
    })().catch((error) => (console.error("Card snapshot failed", error), false));
    snap.current = entry;
    return entry.ready;
  }
  /** Resolves once a fresh snapshot is in, or after ~150ms if an older one can stand in: the peel never waits on a slow capture.
   * The fresh one replaces it on the GPU when it lands, and the running animation draws it on its next frame. */
  function textureReady(): Promise<boolean> {
    const fresh = snapshot().then((ok) => ok || hasTexture.current);
    return hasTexture.current ? Promise.race([fresh, new Promise<boolean>((r) => setTimeout(() => r(true), 150))]) : fresh;
  }
  const prewarm = useEffectEvent(() => snapshot());
  useEffect(() => {
    if (!scale) return;
    const t = setTimeout(prewarm, 500);
    return () => clearTimeout(t);
  }, [contentKey, scale]);

  function getCurl() {
    if (curl.current === undefined) curl.current = canvasRef.current ? PageCurl.create(canvasRef.current) : null;
    return curl.current && !curl.current.lost ? curl.current : null;
  }

  // If Chrome drops the WebGL context, rebuild the renderer and retake the snapshot once it's restored.
  // Meanwhile getCurl() is null, so the card switches straight away instead of animating an invisible curl.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onLost = (e: Event) => {
      e.preventDefault(); // allows the browser to restore it
      tween.current?.progress(1);
    };
    const onRestored = () => {
      curl.current = undefined;
      snap.current = null;
      hasTexture.current = false;
      void prewarm();
    };
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);
    return () => {
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
    };
  }, [canvasRef]);

  function draw() {
    const stage = stageRef.current, canvas = canvasRef.current, renderer = getCurl();
    if (!stage || !canvas || !renderer) return;
    const p = pull.current;
    const rect = stage.getBoundingClientRect();
    renderer.draw({ origin: { x: rect.left, y: rect.top }, scale, n: p.n, a: axis(p), r: radius(p.d) });
    // the sheet fades as it flies clear, so it never pops out of sight
    const full = fullPull(p);
    canvas.style.opacity = String(1 - Math.min(1, Math.max(0, (p.d - full * 0.8) / (full * 0.2))));
  }

  /** Animates the pull to `to` (0 = flat, full = off the card), then settles. */
  function animate(to: number, { duration, ease, opened }: { duration: number; ease: string; opened: boolean }) {
    tween.current?.kill();
    settled.current = opened;
    if (reducedMotion() || !getCurl()) {
      pull.current.d = to;
      return setPhase(opened ? "open" : "closed");
    }
    setPhase("peeling");
    tween.current = gsap.to(pull.current, { d: to, duration, ease, onUpdate: draw, onComplete: () => setPhase(opened ? "open" : "closed") });
  }

  // Open/close asked for from outside (button, card click): peel from the top-right corner, or curl back.
  const follow = useEffectEvent(async (next: boolean) => {
    if (next === settled.current) return;
    settled.current = next;
    if (getCurl() && !reducedMotion()) await textureReady();
    if (next) {
      pull.current = { ...AUTO, d: 0 };
      animate(fullPull(pull.current), { duration: TIME.open, ease: "power2.inOut", opened: true });
    } else {
      if (pull.current.d === 0) pull.current = { ...AUTO, d: fullPull({ ...AUTO, d: 0 }) };
      // eases out, so the paper is moving back the moment Message is chosen
      animate(0, { duration: TIME.close, ease: "power2.out", opened: false });
    }
  });
  useEffect(() => void follow(open), [open]);

  useEffect(() => () => void tween.current?.kill(), []);

  /** Pointer position in card units. */
  function toCard(e: PointerEvent): Vec {
    const rect = stageRef.current!.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / scale, y: (e.clientY - rect.top) / scale };
  }
  const nearEdge = (p: Vec) => Math.min(p.x, p.y, CARD_W - p.x, CARD_H - p.y) < EDGE_BAND;

  const handlers = {
    onPointerDown(e: PointerEvent<HTMLDivElement>) {
      suppressClick.current = false; // a new press: forget a drag that ended without a click
      if (!enabled || phase !== "closed" || e.button !== 0 || !getCurl()) return;
      const p = toCard(e);
      if (!nearEdge(p)) return;
      drag.current = { start: { x: e.clientX, y: e.clientY }, grab: grabAt(p), cur: { ...p }, live: false, ready: false };
      try {
        e.currentTarget.setPointerCapture(e.pointerId); // keep the drag when the pointer leaves the card
      } catch {} // the pointer was already released
      void snapshot();
    },
    onPointerMove(e: PointerEvent<HTMLDivElement>) {
      const g = drag.current;
      if (!g) {
        // grab cursor along the edge, where a drag peels the paper
        e.currentTarget.style.cursor = enabled && phase === "closed" && getCurl() && nearEdge(toCard(e)) ? "grab" : "";
        return;
      }
      if (!g.live) {
        if (Math.hypot(e.clientX - g.start.x, e.clientY - g.start.y) < 4) return;
        g.live = true;
        (document.activeElement as HTMLElement | null)?.blur?.(); // drop a selected sticker's handles
        tween.current?.kill();
        e.currentTarget.style.cursor = "grabbing";
      }
      const p = toCard(e);
      const step = () => {
        pull.current = pullTo(g.grab, g.cur);
        if (g.ready) draw();
      };
      // the flap eases after the pointer rather than snapping to it
      g.follow = gsap.to(g.cur, { x: p.x, y: p.y, duration: reducedMotion() ? 0 : TIME.follow, ease: "power3.out", overwrite: true, onUpdate: step });
      if (!g.ready)
        void textureReady().then((ok) => {
          if (!ok || drag.current !== g) return;
          g.ready = true;
          setPhase("peeling");
          step();
        });
    },
    onPointerUp(e: PointerEvent<HTMLDivElement>) {
      const g = drag.current;
      drag.current = null;
      e.currentTarget.style.cursor = "";
      if (!g?.live) return;
      g.follow?.kill();
      pull.current = pullTo(g.grab, g.cur);
      suppressClick.current = true;
      const opened = peeled(pull.current) > OPEN_AT;
      if (opened) animate(fullPull(pull.current), { duration: TIME.releaseOpen, ease: "power2.out", opened: true });
      else animate(0, { duration: TIME.springBack, ease: "power3.out", opened: false });
      if (opened !== open) onOpenChange?.(opened);
    },
  };

  return {
    phase,
    handlers: { ...handlers, onPointerCancel: handlers.onPointerUp },
    /** True once for the click that ends a drag, so it doesn't also toggle the card. */
    consumeClick: () => {
      const was = suppressClick.current;
      suppressClick.current = false;
      return was;
    },
  };
}
