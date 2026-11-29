"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";

gsap.registerPlugin(useGSAP);

export { gsap, useGSAP };

/** GSAP tweens skip themselves when this is true; CSS motion is handled by the reduced-motion rule in globals.css. */
export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
