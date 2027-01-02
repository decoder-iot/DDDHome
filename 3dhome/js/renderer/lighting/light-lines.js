import * as THREE from 'three';
import { LOOP_OPEN_SIDES } from '../../domain/devices/light-profile.js';

// Line-family sources (line / rect / ring) are integrated in the fragment
// shader (48 samples per source) instead of spawning 3/5/7 PointLights. This
// module owns their logical records and the shared uniform block consumed by
// InteriorMaterial. Point lamps keep the real THREE.PointLight path.
export const LINE_SLOTS = 8;
export const LINE_SEGMENTS = 48;
// Rect bands are measured on the outer frame; the shader walks the band's
// 6 cm centreline, 3 cm inside the outer edge.
export const LOOP_BAND = 0.06;

export const lineUniforms = {
  uLineCount: { value: 0 },
  // shape: x=code (0 line, 1 rect, 2 ring/ellipse), y=a (length | w | rx), z=b (d | rz), w=yaw
  uLineShape: { value: Array.from({ length: LINE_SLOTS }, () => new THREE.Vector4(0, 1, 0, 0)) },
  uLineOrigin: { value: Array.from({ length: LINE_SLOTS }, () => new THREE.Vector3()) },
  uLineColor: { value: Array.from({ length: LINE_SLOTS }, () => new THREE.Vector3()) },
  uLinePower: { value: new Float32Array(LINE_SLOTS) },
  uLineBeamDir: { value: Array.from({ length: LINE_SLOTS }, () => new THREE.Vector3(0, -1, 0)) },
  uLineBeamCos: { value: new Float32Array(LINE_SLOTS).fill(-2) },
  uLineBeamOuter: { value: new Float32Array(LINE_SLOTS).fill(-2) },
  // x=centreline corner radius (m), y=open side code (0 none, 1 front, 2 right, 3 back, 4 left)
  uLineExtra: { value: Array.from({ length: LINE_SLOTS }, () => new THREE.Vector4(0, 0, 0, 0)) },
  // Wall-occlusion layer per slot; written by updateLightOcclusion because it
  // depends on how many PointLights precede the strips in the depth texture.
  uLineLayer: { value: new Int32Array(LINE_SLOTS) },
};

/** key → source record. Insertion order is the stable slot order. */
export const lineSources = new Map();

/** Map a lightProfile to the shader shape parameters (shared with tests). */
export function lineShapeOf(profile) {
  if (profile.shape === 'rect') {
    const w = profile.size.w, d = profile.size.d;
    const radius = Math.max(0, Math.min(profile.rounding?.radius ?? 0, Math.min(w, d) / 2));
    const open = Math.max(0, LOOP_OPEN_SIDES.indexOf(profile.rounding?.open ?? 'none'));
    return { shapeCode: 1, a: w, b: d, round: Math.max(0, radius - LOOP_BAND / 2), open };
  }
  if (profile.shape === 'ring') return { shapeCode: 2, a: profile.size.r, b: profile.size.r, round: 0, open: 0 };
  return { shapeCode: 0, a: profile.size.length, b: 0, round: 0, open: 0 };
}

/**
 * CPU mirror of the GLSL rect band path: a rounded-rectangle centreline with
 * an optional omitted side (three-side wall-hugging run). `hw`/`hd` are the
 * centreline half extents, `rc` the centreline corner radius, `open` 0 none,
 * 1 front (-Z), 2 right (+X), 3 back (+Z), 4 left (-X). Omitting a side drops
 * its straight run and the two adjacent corner arcs, and extends the two
 * neighbouring runs to the omitted side's line.
 */
export function rectBandPoint(hw, hd, rc, open, t) {
  const arc = rc * Math.PI / 2;
  let lenF = Math.max(0, 2 * hw - 2 * rc), lenR = Math.max(0, 2 * hd - 2 * rc);
  let lenB = lenF, lenL = lenR;
  let aFR = arc, aBR = arc, aBL = arc, aFL = arc;
  let xF0 = -hw + rc, xF1 = hw - rc;
  let xB0 = hw - rc, xB1 = -hw + rc;
  let zR0 = -hd + rc, zR1 = hd - rc;
  let zL0 = hd - rc, zL1 = -hd + rc;
  if (open === 1) { lenF = 0; aFL = 0; aFR = 0; zR0 = -hd; zL1 = -hd; lenR += rc; lenL += rc; }
  else if (open === 2) { lenR = 0; aFR = 0; aBR = 0; xF1 = hw; xB0 = hw; lenF += rc; lenB += rc; }
  else if (open === 3) { lenB = 0; aBR = 0; aBL = 0; zR1 = hd; zL0 = hd; lenR += rc; lenL += rc; }
  else if (open === 4) { lenL = 0; aBL = 0; aFL = 0; xF0 = -hw; xB1 = -hw; lenF += rc; lenB += rc; }
  const total = lenF + aFR + lenR + aBR + lenB + aBL + lenL + aFL;
  let u = (((t % 1) + 1) % 1) * total;
  if (u < lenF) return [xF0 + u, -hd];
  u -= lenF;
  if (u < aFR) { const a = -Math.PI / 2 + (rc > 0 ? u / rc : 0); return [hw - rc + rc * Math.cos(a), -hd + rc + rc * Math.sin(a)]; }
  u -= aFR;
  if (u < lenR) return [hw, zR0 + u];
  u -= lenR;
  if (u < aBR) { const a = rc > 0 ? u / rc : 0; return [hw - rc + rc * Math.cos(a), hd - rc + rc * Math.sin(a)]; }
  u -= aBR;
  if (u < lenB) return [xB0 - u, hd];
  u -= lenB;
  if (u < aBL) { const a = Math.PI / 2 + (rc > 0 ? u / rc : 0); return [-hw + rc + rc * Math.cos(a), hd - rc + rc * Math.sin(a)]; }
  u -= aBL;
  if (u < lenL) return [-hw, zL0 - u];
  u -= lenL;
  const a = Math.PI + (rc > 0 ? u / rc : 0);
  return [-hw + rc + rc * Math.cos(a), -hd + rc + rc * Math.sin(a)];
}

/**
 * CPU mirror of the GLSL `linePointAt`: local point at t ∈ [0, 1) for a strip
 * centered on its origin. Rect walks the 6 cm band centreline (rounded corners
 * and optional open side); ring is a circle of radius a (or ellipse rx=a,
 * rz=b when b > 0); line spans [-length/2, +length/2] along local X.
 */
export function linePointAt(shapeCode, a, b, yaw, t, round = 0, open = 0) {
  let lx, lz;
  if (shapeCode === 0) {
    lx = (t - 0.5) * a; lz = 0;
  } else if (shapeCode === 2) {
    const rx = a, rz = b > 0 ? b : a;
    const angle = Math.PI * 2 * t;
    lx = Math.cos(angle) * rx; lz = Math.sin(angle) * rz;
  } else {
    const hw = Math.max(.01, a / 2 - LOOP_BAND / 2), hd = Math.max(.01, b / 2 - LOOP_BAND / 2);
    const rc = Math.max(0, Math.min(round, hw, hd));
    [lx, lz] = rectBandPoint(hw, hd, rc, open, t);
  }
  const c = Math.cos(yaw || 0), s = Math.sin(yaw || 0);
  return [c * lx + s * lz, -s * lx + c * lz];
}

const activeOf = src => src.rawIntensity > 0 || src.current > 0 || src.target > 0;

/** Active records in slot order (bounded by LINE_SLOTS). */
export function activeLineSources() {
  const active = [];
  for (const src of lineSources.values()) {
    if (!activeOf(src)) continue;
    active.push(src);
    if (active.length === LINE_SLOTS) break;
  }
  return active;
}

/**
 * Create or update a strip source. Records follow the device id, but across an
 * all-floor handoff the key changes while floorId/sourceId stay; adopt the old
 * record so it keeps fading instead of popping.
 */
export function upsertLineSource({ key, profile, color, rawIntensity, floorId, sourceId }) {
  let src = lineSources.get(key);
  if (!src) {
    for (const [oldKey, candidate] of lineSources) {
      if (candidate.floorId === floorId && candidate.sourceId === sourceId) {
        lineSources.delete(oldKey);
        src = candidate;
        lineSources.set(key, src);
        break;
      }
    }
  }
  if (!src) {
    src = { key, current: 0, target: 0, fadeFrom: 0, fadeElapsed: 0 };
    lineSources.set(key, src);
  }
  const shape = lineShapeOf(profile);
  src.key = key;
  src.x = profile.origin.x; src.y = profile.origin.y; src.z = profile.origin.z;
  src.yaw = profile.yaw;
  src.shapeCode = shape.shapeCode; src.a = shape.a; src.b = shape.b;
  src.round = shape.round; src.open = shape.open;
  src.beam = profile.beam;
  src.color = color;
  src.rawIntensity = rawIntensity;
  src.floorId = floorId;
  src.sourceId = sourceId;
  return src;
}

export function removeLineSource(key) {
  return lineSources.delete(key);
}

export function clearLineSources() {
  lineSources.clear();
  lineUniforms.uLineCount.value = 0;
  lineUniforms.uLinePower.value.fill(0);
  lineUniforms.uLineBeamCos.value.fill(-2);
  lineUniforms.uLineBeamOuter.value.fill(-2);
  for (const extra of lineUniforms.uLineExtra.value) extra.set(0, 0, 0, 0);
}

export function pruneLineSources() {
  for (const [key, src] of lineSources) {
    if (src.rawIntensity <= 0 && src.current <= 0 && (src.target || 0) <= 0) lineSources.delete(key);
  }
}

let overflowWarned = false;
let lastActive = 0;

/** Copy the active records into the shared shader uniforms. */
export function writeLineUniforms() {
  const active = activeLineSources();
  if (lineSources.size > LINE_SLOTS && !overflowWarned) {
    overflowWarned = true;
    console.warn(`light-lines: only ${LINE_SLOTS} line sources are rendered; ${lineSources.size} registered`);
  }
  lastActive = active.length;
  lineUniforms.uLineCount.value = active.length;
  for (let i = 0; i < LINE_SLOTS; i++) {
    const src = active[i];
    if (!src) {
      lineUniforms.uLinePower.value[i] = 0;
      lineUniforms.uLineBeamCos.value[i] = -2;
      lineUniforms.uLineBeamOuter.value[i] = -2;
      lineUniforms.uLineExtra.value[i].set(0, 0, 0, 0);
      continue;
    }
    lineUniforms.uLineShape.value[i].set(src.shapeCode, src.a, src.b, src.yaw || 0);
    lineUniforms.uLineExtra.value[i].set(src.round || 0, src.open || 0, 0, 0);
    lineUniforms.uLineOrigin.value[i].set(src.x, src.y, src.z);
    lineUniforms.uLineColor.value[i].set(src.color.r, src.color.g, src.color.b);
    lineUniforms.uLinePower.value[i] = src.current;
    if (src.beam) {
      lineUniforms.uLineBeamDir.value[i].set(src.beam.dir[0], src.beam.dir[1], src.beam.dir[2]);
      lineUniforms.uLineBeamCos.value[i] = src.beam.cos;
      lineUniforms.uLineBeamOuter.value[i] = src.beam.outer ?? src.beam.cos - .30;
    } else {
      lineUniforms.uLineBeamCos.value[i] = -2;
      lineUniforms.uLineBeamOuter.value[i] = -2;
    }
  }
  return lastActive;
}
