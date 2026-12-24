export function reorderIds(ids, fromIndex, toIndex) {
  if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex) || fromIndex < 0 || toIndex < 0 || fromIndex >= ids.length || toIndex >= ids.length) return [...ids];
  const next = [...ids];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function swipeStep(deltaX, deltaY, velocityX = 0, width = 320) {
  if (Math.abs(deltaX) < 10 || Math.abs(deltaX) <= Math.abs(deltaY)) return 0;
  if (Math.abs(deltaX) < Math.max(50, width * 0.16) && Math.abs(velocityX) < 0.65) return 0;
  return deltaX < 0 ? 1 : -1;
}

export function rubberband(overshoot, dimension, constant = 0.55) {
  if (!dimension) return 0;
  return overshoot * dimension * constant / (dimension + constant * Math.abs(overshoot));
}
