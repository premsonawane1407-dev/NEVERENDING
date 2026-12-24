/**
 * Skeleton layout of the Huntress: joint positions in the bind (T-pose) space of a baked model, Mixamo-style names (Hips, Spine, Spine1, Spine2, Neck, Head, Left/Right...),
 * every joint orientation = world axes in the bind pose so procedural animation can think in world directions (x sideways, y up, z forward).
 * The numbers are measured from the baked mesh (slice analysis + overlays, tools/characters/rigview.mjs); per-model differences go in a `fit` object that overrides them.
 */
export const CALM_FIT = {
  // The spine is an S-curve in side view (measured torso depth: pelvis centre ~ +0.03, waist ~ +0.05, vertebrae in the back third of the trunk): lumbar curve forward, ribcage curve back, neck forward again.
  hips: [0, 0.89, 0.03], spine: [0, 0.99, 0.045], spine1: [0, 1.11, 0.04], spine2: [0, 1.25, 0.015], neck: [0, 1.39, -0.015], head: [0, 1.465, 0.005], headTop: [0, 1.68, 0.03],
  /** left side, x > 0 (the character faces +z, so her left is +x) */
  shoulder: [0.035, 1.36, 0.04],   // sternoclavicular joint: in front of the spine, the collarbone runs back to the shoulder
  arm: [0.17, 1.32, -0.01], foreArm: [0.33, 1.275, -0.015], hand: [0.475, 1.243, 0.0], handEnd: [0.59, 1.19, 0.01],
  upLeg: [0.085, 0.855, 0.025],   // femoral head: forward of the knee/ankle line
  leg: [0.098, 0.50, 0.005], foot: [0.098, 0.085, 0.0], toeBase: [0.098, 0.03, 0.115], toeEnd: [0.098, 0.012, 0.17],
  /** fingers: z of the finger, knuckle x, joint x offsets to PIP, DIP, tip; y follows the hand line */
  handLine: { x0: 0.475, y0: 1.243, slope: -0.49, lift: -0.003 },
  fingers: { Index: { z: 0.026, x: [0.537, 0.554, 0.568, 0.580] }, Middle: { z: 0.008, x: [0.541, 0.560, 0.576, 0.590] }, Ring: { z: -0.009, x: [0.538, 0.556, 0.571, 0.583] }, Pinky: { z: -0.024, x: [0.530, 0.545, 0.557, 0.567] } },
  thumb: [[0.49, 1.226, 0.028], [0.505, 1.214, 0.045], [0.518, 1.203, 0.059], [0.526, 1.195, 0.07]],
  /** metres the whole shoulder girdle and arms are moved toward the midline (see anatomy.mjs): narrower, more feminine shoulders */
  shoulderNarrow: 0.022,
  /** soft-tissue regions that jiggle at runtime (src/characters/realism/SoftBody.ts): bust (centre per breast), upper arms and thighs (centre = this fraction along the bone) with a Gaussian radius in metres */
  jiggle: { cx: 0, bust: { dx: 0.062, y: 1.235, z: 0.13, r: 0.085 }, arm: { t: 0.5, r: 0.07 }, thigh: { t: 0.4, r: 0.12 } },
};

/**
 * The jiggle regions of a fit: id (0..5, the index into the shader's uniform array), driver bone, centre in bind space, radius, and which bones' skin weights
 * the region may claim (a vertex that mostly follows another bone, e.g. the arm beside the bust, gets little of it).
 * @returns {{id:number,name:string,bone:string,centre:number[],r:number,claim:Record<string,number>}[]}
 */
export function jiggleRegions(fit, J) {
  const g = fit.jiggle, R = [];
  // the skirt (id 6): the pelvis is its driver; the point it springs from hangs 20 cm below the hips (the hem's own acceleration is the pelvis's plus its turning)
  if (J.Hips && fit.skirt !== false) R.push({ id: 6, name: 'skirt', bone: 'Hips', centre: [J.Hips[0], J.Hips[1] - 0.2, J.Hips[2]], r: 0.001, claim: {} });
  if (!g) return R;
  for (const [S, s] of [['Left', 1], ['Right', -1]]) R.push({ id: s > 0 ? 0 : 1, name: 'bust' + S, bone: 'Spine2', centre: [g.cx + s * g.bust.dx, g.bust.y, g.bust.z], r: g.bust.r, claim: { Spine: 1, Spine1: 1, Spine2: 1 } });
  for (const [S, s] of [['Left', 1], ['Right', -1]]) { const a = J[S + 'Arm'], b = J[S + 'ForeArm']; if (a && b) R.push({ id: s > 0 ? 2 : 3, name: 'arm' + S, bone: S + 'Arm', centre: a.map((v, k) => v + (b[k] - v) * g.arm.t), r: g.arm.r, claim: { [S + 'Arm']: 1, [S + 'Shoulder']: 0.3 } }); }
  for (const [S, s] of [['Left', 1], ['Right', -1]]) { const a = J[S + 'UpLeg'], b = J[S + 'Leg']; if (a && b) R.push({ id: s > 0 ? 4 : 5, name: 'thigh' + S, bone: S + 'UpLeg', centre: a.map((v, k) => v + (b[k] - v) * g.thigh.t), r: g.thigh.r, claim: { [S + 'UpLeg']: 1, [S + 'Leg']: 0.35 } }); }
  return R;
}

/** @returns {{name:string,parent:string|null,pos:number[]}[]} parents always come before their children */
export function buildJoints(fit = CALM_FIT) {
  const J = []; const add = (name, parent, pos) => J.push({ name, parent, pos: pos.map((v) => +v.toFixed(5)) });
  add('Hips', null, fit.hips); add('Spine', 'Hips', fit.spine); add('Spine1', 'Spine', fit.spine1); add('Spine2', 'Spine1', fit.spine2); add('Neck', 'Spine2', fit.neck); add('Head', 'Neck', fit.head); add('HeadTop', 'Head', fit.headTop);
  for (const [S, s] of [['Left', 1], ['Right', -1]]) {
    const m = (p) => [p[0] * s, p[1], p[2]]; const dn = fit.shoulderNarrow ?? 0, ma = (p) => m([p[0] - dn, p[1], p[2]]);   // arm-chain joints: moved in by the shoulder narrowing
    add(S + 'Shoulder', 'Spine2', m(fit.shoulder)); add(S + 'Arm', S + 'Shoulder', ma(fit.arm)); add(S + 'ForeArm', S + 'Arm', ma(fit.foreArm));
    const fa = fit.foreArm, ha = fit.hand; add(S + 'ForeArmTwist', S + 'ForeArm', ma([(fa[0] + ha[0]) / 2, (fa[1] + ha[1]) / 2, (fa[2] + ha[2]) / 2]));
    add(S + 'Hand', S + 'ForeArm', ma(fit.hand));
    const hl = fit.handLine, yAt = (x) => hl.y0 + hl.slope * (x - hl.x0) + hl.lift;
    if (!fit.noFingers) for (const [F, d] of Object.entries(fit.fingers)) { let parent = S + 'Hand'; d.x.forEach((x, k) => { const name = `${S}Hand${F}${k + 1}`; add(name, parent, ma([x, yAt(x), d.z])); parent = name; }); }
    let parent = S + 'Hand'; if (!fit.noFingers) fit.thumb.forEach((p, k) => { const name = `${S}HandThumb${k + 1}`; add(name, parent, ma(p)); parent = name; });
    add(S + 'UpLeg', 'Hips', m(fit.upLeg)); add(S + 'Leg', S + 'UpLeg', m(fit.leg)); add(S + 'Foot', S + 'Leg', m(fit.foot)); add(S + 'ToeBase', S + 'Foot', m(fit.toeBase)); add(S + 'ToeEnd', S + 'ToeBase', m(fit.toeEnd));
  }
  // asymmetric or non-T poses (the chainsaw state): explicit world positions for any joint, by name
  for (const [name, pos] of Object.entries(fit.override ?? {})) { const j = J.find((q) => q.name === name); if (!j) throw new Error('override for unknown joint ' + name); j.pos = pos.map((v) => +v.toFixed(5)); }
  return J;
}
