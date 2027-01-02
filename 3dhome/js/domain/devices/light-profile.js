import { deviceModel } from './registry.js';

// The single source contract for a lamp. Pure domain logic: no DOM, no Three,
// no visibility (modelHidden lives in device-presentation.js, never here).
// Inputs: model preset (lighting/definition.js), optional `dev.light` overrides,
// placement/scale, and live on/brightness for the render-time `level`.
const DEFAULT_Y = 1.2;
export const LIGHT_SHAPES = Object.freeze(['point', 'line', 'rect', 'ring']);
// Rect band options (stage 6): a corner radius (metres, clamped to half the
// shorter side) and an optional omitted side for three-side wall-hugging runs.
// Radius + square frame = a true circle; radius + rectangle = a stadium loop.
export const LOOP_OPEN_SIDES = Object.freeze(['none', 'front', 'right', 'back', 'left']);

/** Model-level preset for a modelId (or null for the mesh-less free light). */
export function lightPreset(modelId) {
  return deviceModel(modelId)?.light ?? null;
}

/**
 * Height of the emissive origin in metres.
 * - Fixture presets hang below the placement point: `origin.drop` scaled on Y.
 * - Mesh-less presets and the free light emit at the placement height plus an
 *   optional `dev.light.offsetY`, never below the floor of their storey.
 *   (The historical 2.1 m clamp for free lights is gone since stage 3.)
 */
export function lightOriginY(dev, preset = lightPreset(dev.modelId)) {
  const floor = (dev.floorOffset || 0) + .02;
  const y = dev.y ?? DEFAULT_Y;
  const drop = preset?.origin?.drop;
  const lift = Number.isFinite(dev.light?.offsetY) ? dev.light.offsetY : preset?.origin?.offset ?? 0;
  if (Number.isFinite(drop)) return Math.max(floor, y - drop * (dev.scale?.y || 1) + lift);
  return Math.max(floor, y + lift);
}

const positive = value => Number.isFinite(value) && value > 0;

function sizeOf(shape, dev) {
  const override = dev.light?.size;
  const sx = Math.abs(dev.scale?.x || 1), sz = Math.abs(dev.scale?.z || 1);
  if (shape === 'line') return { length: positive(override?.length) ? override.length : sx };
  if (shape === 'rect') return {
    w: positive(override?.w) ? override.w : sx,
    d: positive(override?.d) ? override.d : sz,
  };
  if (shape === 'ring') return { r: positive(override?.r) ? override.r : Math.max(sx, sz) / 2 };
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

// beam:{pitch,angle} in degrees: pitch is elevation above horizontal (negative
// = down), angle is the full cone width (0-180; 180 = hemisphere). Local -Z is
// the face. `dev.light.beam` overrides the preset, and an explicit null makes
// the source omnidirectional. `cos` is the inner (full-brightness) edge and
// `outer` the 3% soft edge 8 degrees wider: the soft falloff is a fixed angular
// width, so narrow cones actually narrow instead of keeping a 45-degree skirt.
const BEAM_SOFT_DEG = 8;
function resolveBeam(preset, dev, yaw) {
  const beam = dev.light?.beam !== undefined ? dev.light.beam : (dev.beam ?? preset?.beam);
  if (!beam || !Number.isFinite(beam.pitch) || !Number.isFinite(beam.angle)) return null;
  const pitch = beam.pitch * Math.PI / 180;
  const ly = Math.sin(pitch), lz = -Math.cos(pitch);
  const half = Math.max(0, Math.min(180, beam.angle)) * Math.PI / 360;
  const outer = Math.min(Math.PI, half + BEAM_SOFT_DEG * Math.PI / 180);
  return Object.freeze({
    dir: Object.freeze([lz * Math.sin(yaw), ly, lz * Math.cos(yaw)]),
    cos: Math.cos(half),
    outer: Math.cos(outer),
  });
}

/**
 * lightProfile(dev) — frozen source description consumed by rendering, cards
 * and validation. Does not read `modelHidden` or any HA state.
 * Device-level overrides: `dev.light.shape`, `dev.light.size`, `dev.light.beam`,
 * `dev.light.offsetY` (lift), `dev.light.yaw` (extra rotation), and for rect
 * bands `dev.light.radius` (corner radius) / `dev.light.openSide`.
 */
export function lightProfile(dev) {
  if (dev?.type !== 'light') return null;
  const preset = lightPreset(dev.modelId);
  const requested = dev.light?.shape;
  const shape = LIGHT_SHAPES.includes(requested) ? requested : preset?.shape ?? 'point';
  const size = sizeOf(shape, dev);
  const yaw = (dev.rotY || 0) + (Number.isFinite(dev.light?.yaw) ? dev.light.yaw : 0);
  return Object.freeze({
    id: dev.id ?? null,
    form: preset?.form ?? 'none',
    shape,
    origin: Object.freeze({ x: dev.x, y: lightOriginY(dev, preset), z: dev.z }),
    size: size ? Object.freeze(size) : null,
    rounding: roundingOf(shape, dev, size),
    yaw,
    beam: resolveBeam(preset, dev, yaw),
    power: preset?.power ?? 1,
    level: dev.on && dev.brightness > 0 ? dev.brightness / 100 : 0,
  });
}
