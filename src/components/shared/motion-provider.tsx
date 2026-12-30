"use client";

import * as React from "react";
import { MotionConfig } from "motion/react";

/**
 * Wraps the app in MotionConfig so animations automatically respect prefers-reduced-motion.
 */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
