export type Point = { x: number; y: number };

export type TextTransform = {
  x: number;
  y: number;
  scale: number;
  rotation: number;
};

export type SwipeKind = 'tap' | 'close' | 'next-artist' | 'prev-artist' | 'none';

const TAP_SLOP = 12;
const SWIPE_MIN = 56;

export function touchDistance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function touchAngle(a: Point, b: Point): number {
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
}

/** Continue a drag from the text's current position, not from the origin. */
export function continueDrag(
  origin: Pick<TextTransform, 'x' | 'y'>,
  dx: number,
  dy: number,
  bounds?: { width: number; height: number }
): { x: number; y: number } {
  if (!bounds) return { x: origin.x + dx, y: origin.y + dy };
  const x = origin.x + dx / bounds.width;
  const y = origin.y + dy / bounds.height;
  return {
    x: Math.min(0.92, Math.max(0.08, x)),
    y: Math.min(0.92, Math.max(0.08, y)),
  };
}

/** Scale and rotate from the gesture start, using two-finger distance and angle. */
export function pinchTransform(
  start: Pick<TextTransform, 'scale' | 'rotation'>,
  startDistance: number,
  startAngle: number,
  distance: number,
  angle: number
): { scale: number; rotation: number } {
  const ratio = startDistance > 0 ? distance / startDistance : 1;
  let delta = angle - startAngle;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return {
    scale: Math.min(2.2, Math.max(0.5, start.scale * ratio)),
    rotation: start.rotation + delta,
  };
}

export function classifySwipe(dx: number, dy: number): SwipeKind {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < TAP_SLOP && ay < TAP_SLOP) return 'tap';
  if (ay >= SWIPE_MIN && ay > ax && dy > 0) return 'close';
  if (ax >= SWIPE_MIN && ax > ay) return dx < 0 ? 'next-artist' : 'prev-artist';
  return 'none';
}
