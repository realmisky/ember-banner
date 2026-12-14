// Ember Banner — motion curves. Every animation in the game samples
// one of these instead of rolling its own easing, so a hop, a lunge
// and a banner all share the same physical vocabulary: things
// accelerate out of a crouch, overshoot a touch, and settle.
//
// The curves are pure functions of t in [0, 1]. main.js owns the
// sequencing (which unit, how long); this file owns the shape.

/** Smooth both ends: the default for travel between two points. */
export function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

/** Fast start, gentle arrival: strikes and slams. */
export function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

/** Slow start, fast finish: wind-ups and anticipation. */
export function easeInQuad(t) {
  return t * t;
}

/**
 * Overshoot then settle, like a spring released past its rest point.
 * Used where a body should feel elastic rather than mechanical.
 */
export function easeOutBack(t, strength = 1.4) {
  const u = t - 1;
  return 1 + (strength + 1) * u * u * u + strength * u * u;
}

/**
 * One hop of a bounding step: rises quickly, hangs a moment at the
 * top, drops faster than it rose. Returns height as a fraction.
 */
export function hopArc(t) {
  const rise = Math.sin(Math.min(1, t * 1.12) * Math.PI);
  return Math.pow(rise, 0.82);
}

/**
 * Squash-and-stretch profile for a hop: stretched tall mid-air,
 * compressed in the last instants before touchdown. Positive is
 * stretch, negative is squash; the landing spring in main.js
 * finishes the recovery after the step ends.
 */
export function hopSquash(t) {
  if (t > 0.86) return -(t - 0.86) * 1.5;
  return Math.sin(t * Math.PI) * 0.13;
}

/**
 * Exponential settle factor for springs (squash, recoil): multiply
 * the current value by this each frame. Frame-rate independent
 * because it is raised to the elapsed seconds.
 */
export function springDecay(rate, dt) {
  return Math.pow(rate, dt);
}

/** Clamp helper shared by the animation code. */
export function clamp01(t) {
  return Math.max(0, Math.min(1, t));
}
