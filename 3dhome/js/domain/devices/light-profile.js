import { deviceModel } from './registry.js';
import { poseBasis, basisVector } from '../pose.js';

// The single source contract for a lamp. Pure domain logic: no DOM, no Three,
// no visibility (modelHidden lives in device-presentation.js, never here).
// Inputs: model preset (lighting/definition.js), optional `dev.light` overrides,
// placement/pose, and live on/brightness for the render-time `level`.
const DEFAULT_Y = 1.2;
const DEFAULT_FACE = Object.freeze([0, -1, 0]);
export const LIGHT_SHAPES = Object.freeze(['point', 'line', 'rect', 'ring']);
// Rect band options (stage 6): a corner radius (metres, clamped to half the
// shorter side) and an optional omitted side for three-side wall-hugging runs.
// Radius + square frame = a true circle; radius + rectangle = a stadium loop.
export const LOOP_OPEN_SIDES = Object.freeze(['none', 'front', 'right', 'back', 'left']);

/** Model-level preset for a modelId (or null for the mesh-less free light). */
export function lightPreset(modelId) {
  return deviceModel(modelId)?.light ?? null;
}

const finiteOr = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const yawOf = dev => finiteOr(dev.rotY) + finiteOr(dev.light?.yaw);
/** The world axes of the fixture: Ry(yaw)·Rx(rotX)·Rz(rotZ). */
export function lightBasis(dev) {
  return poseBasis(finiteOr(dev.rotX), yawOf(dev), finiteOr(dev.rotZ));
}

// Local offset of the emissive origin: fixtures hang below the placement point
// by `drop` scaled on Y; free lights / pure sources emit from the placement
// point plus an optional lift. Positive is always local up (+Y).
function localLift(dev, preset) {
  const drop = preset?.origin?.drop;
  const lift = Number.isFinite(dev.light?.offsetY) ? dev.light.offsetY : preset?.origin?.offset ?? 0;
  // Fixed cross-section models (strips) keep their drop in metres regardless
  // of scale.y, matching the white model whose thickness ignores scale.y.
  const yScale = deviceModel(dev.modelId)?.span?.fixedY ? 1 : (dev.scale?.y || 1);
  return (Number.isFinite(drop) ? -drop * yScale : 0) + lift;
}

/**
 * World-space emissive origin. Rotates the local lift with the fixture pose
 * and keeps the historical floor clamp on Y. Unrotated fixtures reduce exactly
 * to the old `y - drop·scale.y + lift`.
 */
export function lightOrigin(dev, preset = lightPreset(dev.modelId)) {
  const basis = lightBasis(dev);
  const lift = localLift(dev, preset);
  const floor = (dev.floorOffset || 0) + .02;
  const y = (dev.y ?? DEFAULT_Y) + basis.y[1] * lift;
  const clamped = Math.max(floor, y);
  return Object.freeze({
    x: (dev.x ?? 0) + basis.y[0] * lift,
    y: clamped,
    z: (dev.z ?? 0) + basis.y[2] * lift,
  });
}

/** Scalar Y of the emissive origin (kept for legacy consumers and tests). */
export function lightOriginY(dev, preset = lightPreset(dev.modelId)) {
  return lightOrigin(dev, preset).y;
}

const positive = value => Number.isFinite(value) && value > 0;

function sizeOf(shape, dev, preset) {
  const override = dev.light?.size;
  const sx = Math.abs(dev.scale?.x || 1), sz = Math.abs(dev.scale?.z || 1);
  if (shape === 'line') return { length: positive(override?.length) ? override.length : sx };
  if (shape === 'rect') return {
    w: positive(override?.w) ? override.w : sx,
    d: positive(override?.d) ? override.d : sz,
  };
  if (shape === 'ring') {
    // A preset may declare its emitting disc radius (downlight: 4.5 cm);
    // loop bands without one keep their half-span as the ring radius.
    const base = positive(preset?.size?.r) ? preset.size.r : Math.max(sx, sz) / 2;
    return { r: positive(override?.r) ? override.r : base * Math.max(sx, sz) };
  }
  return null;
}

function roundingOf(shape, dev, size) {
  if (shape !== 'rect') return null;
  const raw = dev.light?.radius;
  const limit = Math.min(size.w, size.d) / 2;
  const radius = Number.isFinite(raw) ? Math.max(0, Math.min(raw, limit)) : 0;
  const open = LOOP_OPEN_SIDES.includes(dev.light?.openSide) ? dev.light.openSide : 'none';
  return Object.freeze({ radius, open });
}

function faceOf(preset) {
  const raw = preset?.face ?? DEFAULT_FACE;
  const length = Math.hypot(raw[0], raw[1], raw[2]);
  return length > 1e-9 ? [raw[0] / length, raw[1] / length, raw[2] / length] : [...DEFAULT_FACE];
}

// beam:{angle, sweep?} in degrees. `angle` is the full cone width (0-180;
// 180 = hemisphere). The beam axis is the fixture's emitting-face normal
// (`light.face`, default down) rotated by the full 3D pose — no separate pitch
// parameter. For loop sources (rect / ring) `sweep` tilts every sample's cone
// axis away from that normal toward the loop axis (+ = inward, a focusing
// spot) or away from it (- = outward, a spread wash); 0 / absent keeps the
// plain face normal. `dev.light.beam` overrides the preset, and an explicit
// null makes the source omnidirectional. `cos` is the inner (full-brightness)
// edge and `outer` the 3% soft edge 8 degrees wider: the soft falloff is a
// fixed angular width, so narrow cones actually narrow instead of keeping a
// 45-degree skirt. A legacy `pitch` key in stored lab overrides is ignored.
const BEAM_SOFT_DEG = 8;
export const BEAM_SWEEP_LIMIT = 85;
function resolveBeam(preset, dev, basis, shape) {
  const beam = dev.light?.beam !== undefined ? dev.light.beam : (dev.beam ?? preset?.beam);
  if (!beam || !Number.isFinite(beam.angle)) return null;
  const dir = basisVector(basis, faceOf(preset));
  const length = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const half = Math.max(0, Math.min(180, beam.angle)) * Math.PI / 360;
  const outer = Math.min(Math.PI, half + BEAM_SOFT_DEG * Math.PI / 180);
  const loop = shape === 'rect' || shape === 'ring';
  const rawSweep = loop && Number.isFinite(beam.sweep)
    ? Math.max(-BEAM_SWEEP_LIMIT, Math.min(BEAM_SWEEP_LIMIT, beam.sweep)) : 0;
  return Object.freeze({
    dir: Object.freeze([dir[0] / length, dir[1] / length, dir[2] / length]),
    cos: Math.cos(half),
    outer: Math.cos(outer),
    sweep: rawSweep * Math.PI / 180,
  });
}

/**
 * lightProfile(dev) — frozen source description consumed by rendering, cards
 * and validation. Does not read `modelHidden` or any HA state.
 * Device-level overrides: `dev.light.shape`, `dev.light.size`,
 * `dev.light.beam:{angle, sweep?}|null`, `dev.light.offsetY` (local lift),
 * `dev.light.yaw` (extra yaw), and for rect bands `dev.light.radius` /
 * `dev.light.openSide`. Pose: `dev.rotY` (yaw), `dev.rotX` (tilt), `dev.rotZ`
 * (roll), exposed as the frozen world-axis `basis`.
 */
export function lightProfile(dev) {
  if (dev?.type !== 'light') return null;
  const preset = lightPreset(dev.modelId);
  const requested = dev.light?.shape;
  const shape = LIGHT_SHAPES.includes(requested) ? requested : preset?.shape ?? 'point';
  const size = sizeOf(shape, dev, preset);
  const yaw = yawOf(dev);
  const basis = lightBasis(dev);
  return Object.freeze({
    id: dev.id ?? null,
    form: preset?.form ?? 'none',
    shape,
    origin: lightOrigin(dev, preset),
    size: size ? Object.freeze(size) : null,
    rounding: roundingOf(shape, dev, size),
    yaw,
    basis,
    beam: resolveBeam(preset, dev, basis, shape),
    power: preset?.power ?? 1,
    level: dev.on && dev.brightness > 0 ? dev.brightness / 100 : 0,
  });
}
