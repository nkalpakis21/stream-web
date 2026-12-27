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

export type PinchTracker = {
  pointers: Map<number, Point>;
  pinch: { distance: number; angle: number; scale: number; rotation: number } | null;
};

export function createPinchTracker(): PinchTracker {
  return { pointers: new Map(), pinch: null };
}

/** Record a pointer anywhere on the editor. A second pointer starts a pinch from the current text transform. */
export function pinchPointerDown(
  tracker: PinchTracker,
  pointerId: number,
  point: Point,
  layer: Pick<TextTransform, 'scale' | 'rotation'> | null
): void {
  tracker.pointers.set(pointerId, point);
  if (!layer || tracker.pointers.size < 2) return;
  const [a, b] = [...tracker.pointers.values()];
  tracker.pinch = {
    distance: touchDistance(a, b),
    angle: touchAngle(a, b),
    scale: layer.scale,
    rotation: layer.rotation,
  };
}

export function pinchPointerMove(
  tracker: PinchTracker,
  pointerId: number,
  point: Point
): { scale: number; rotation: number } | null {
  if (!tracker.pointers.has(pointerId)) return null;
  tracker.pointers.set(pointerId, point);
  if (tracker.pointers.size < 2 || !tracker.pinch) return null;
  const [a, b] = [...tracker.pointers.values()];
  return pinchTransform(
    { scale: tracker.pinch.scale, rotation: tracker.pinch.rotation },
    tracker.pinch.distance,
    tracker.pinch.angle,
    touchDistance(a, b),
    touchAngle(a, b)
  );
}

export function pinchPointerUp(tracker: PinchTracker, pointerId: number): void {
  tracker.pointers.delete(pointerId);
  if (tracker.pointers.size < 2) tracker.pinch = null;
}

export function classifySwipe(dx: number, dy: number): SwipeKind {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < TAP_SLOP && ay < TAP_SLOP) return 'tap';
  if (ay >= SWIPE_MIN && ay > ax && dy > 0) return 'close';
  if (ax >= SWIPE_MIN && ax > ay) return dx < 0 ? 'next-artist' : 'prev-artist';
  return 'none';
}
