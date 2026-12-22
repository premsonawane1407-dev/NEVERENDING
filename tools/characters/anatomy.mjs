/**
 * Anatomy corrections applied to a baked character while it is rigged (the owner's originals are never touched).
 * Shoulders: the generated mesh has broad, square shoulders (plus puffed sleeves) that read as masculine on a woman of 1.68 m. The shoulder girdle and the
 * arms are moved toward the midline by `delta` metres: the arms move rigidly (no stretching of hands or sleeves), the torso is compressed smoothly across
 * the shoulder band only, so the bust, waist, neck and head are untouched.
 */
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

/** x displacement (metres, toward the midline) of a point of the bind-pose mesh */
export function shoulderDx(x, y, delta) {
  if (!delta) return 0; const ax = Math.abs(x);
  const band = smooth(1.12, 1.22, y) * (1 - smooth(1.40, 1.50, y));      // shoulder / upper-chest height only
  const arm = smooth(0.24, 0.32, ax);                                    // everything beyond the shoulder cap moves as a rigid arm
  const w = Math.max(band, arm) * smooth(0.06, 0.20, ax);
  return -Math.sign(x) * delta * w;
}
