import assert from 'node:assert/strict';
import test from 'node:test';
import { lightProfile, lightOriginY, lightPreset } from '../js/domain/devices/light-profile.js';
import { lightSource } from '../js/domain/devices/light-source.js';
import { DEVICE_MODELS, deviceModel } from '../js/domain/devices/registry.js';
import { validateDevicePresentation, normalizeDevicePresentation, deviceInstallationRange, deviceVerticalExtent } from '../js/domain/devices/device-presentation.js';

const near = (a, b, id) => assert.ok(Math.abs(a - b) < 1e-9, id + ': ' + a + ' ≈ ' + b);

test('legacy lightSource wrapper keeps its historical seven-field shape', () => {
  const plain = { type: 'light', modelId: null, entityId: 'switch.wall', x: 2, y: 2, z: 3, on: true, brightness: 100 };
  assert.deepEqual(lightSource(plain), { shape: 'point', x: 2, y: 2, z: 3, yaw: 0, length: 0, level: 1 });
  assert.equal(lightSource({ ...plain, type: 'switch' }), null);
  const line = { ...plain, modelId: 'light-strip-white', scale: { x: 4, y: 1, z: 1 }, rotY: .7 };
  assert.deepEqual(lightSource(line), { shape: 'line', x: 2, y: 2 - .078, z: 3, yaw: .7, length: 4, level: 1 });
});

test('every light model exposes a preset with form, shape, origin, power and beam', () => {
  const lights = DEVICE_MODELS.filter(model => model.type === 'light');
  assert.equal(lights.length, 6);
  for (const model of lights) {
    const preset = lightPreset(model.id);
    assert.ok(Object.isFrozen(preset), model.id);
    assert.equal(typeof preset.form, 'string', model.id);
    assert.ok(['point', 'line', 'rect', 'ring'].includes(preset.shape), model.id);
    assert.equal(preset.power, 1, model.id);
    assert.equal(model.light, preset, model.id);
    assert.equal(model.lightDrop, preset.origin.drop, model.id);
    assert.equal(model.mesh, true, model.id);
    assert.ok(Number.isFinite(preset.origin.drop), model.id);
    assert.deepEqual([...preset.face], [0, -1, 0], model.id + ' emits down by default');
    assert.ok(Object.isFrozen(preset.face), model.id);
  }
  assert.equal(lightPreset(null), null);
});

test('fixture origins keep v1.0.7 drops; free lights emit at placement height', () => {
  const ceiling = { type: 'light', modelId: 'ceiling-light-white', x: 0, y: 2.65, z: 0 };
  near(lightProfile(ceiling).origin.y, 2.65 - .115, 'ceiling');
  near(lightOriginY({ ...ceiling, scale: { x: 1, y: 2, z: 1 } }), 2.65 - .23, 'ceiling scaled');
  near(lightOriginY({ ...ceiling, y: .05 }), .02, 'ceiling floor clamp');

  const lamp = { type: 'light', modelId: 'table-lamp-white', x: 0, y: .75, z: 0 };
  near(lightProfile(lamp).origin.y, .75 + .28, 'table lamp');
  near(lightOriginY({ ...lamp, scale: { x: 1, y: 2, z: 1 } }), .75 + .56, 'table lamp scaled');

  // Stage 3 removed the 2.1 m clamp: a free light emits at its placement height.
  const free = { type: 'light', modelId: null, x: 0, y: 2, z: 0, floorOffset: 0 };
  near(lightOriginY(free), 2, 'free light emits at y');
  near(lightOriginY({ ...free, y: 1 }), 1, 'free light at 1 m is no longer clamped');
  near(lightOriginY({ ...free, y: .2 }), .2, 'free light honours low placement');
  near(lightOriginY({ ...free, floorOffset: 3, y: 2 }), 3.02, 'free light never drops below its storey floor');
  near(lightOriginY({ ...free, light: { offsetY: .25 } }), 2.25, 'free light honours an explicit lift');
});

test('profile carries shape, size, yaw, power and level without reading visibility', () => {
  const strip = { id: 'd1', type: 'light', modelId: 'light-strip-white', x: 1, y: 2.5, z: -1,
    scale: { x: 4, y: 1, z: 1 }, rotY: .7, on: true, brightness: 40 };
  const profile = lightProfile(strip);
  assert.ok(Object.isFrozen(profile) && Object.isFrozen(profile.origin) && Object.isFrozen(profile.size));
  assert.ok(Object.isFrozen(profile.basis) && Object.isFrozen(profile.basis.x));
  const { basis, ...rest } = profile;
  assert.deepEqual(rest, {
    id: 'd1', form: 'strip', shape: 'line',
    origin: { x: 1, y: 2.5 - .078, z: -1 }, size: { length: 4 }, rounding: null, yaw: .7,
    beam: null, power: 1, level: .4,
  });
  near(basis.x[0], Math.cos(.7), 'basis x x'); near(basis.x[2], -Math.sin(.7), 'basis x z');
  near(basis.z[0], Math.sin(.7), 'basis z x'); near(basis.z[2], Math.cos(.7), 'basis z z');
  near(basis.x[1], 0, 'basis x y'); near(basis.z[1], 0, 'basis z y'); near(basis.y[1], 1, 'basis y y');
  assert.equal(lightProfile({ ...strip, on: false }).level, 0);
  assert.equal(lightProfile({ ...strip, brightness: 0 }).level, 0);

  const loop = { ...strip, modelId: 'loop-light-strip-white', scale: { x: 7.5, y: 5.4, z: 5.4 } };
  assert.equal(lightProfile(loop).shape, 'rect');
  assert.deepEqual({ ...lightProfile(loop).size }, { w: 7.5, d: 5.4 });
  assert.deepEqual({ ...lightProfile(loop).rounding }, { radius: 0, open: 'none' });

  const point = lightProfile({ ...strip, modelId: 'ceiling-light-white' });
  assert.equal(point.form, 'ceiling');
  assert.equal(point.shape, 'point');
  assert.equal(point.size, null);
  assert.equal(point.rounding, null);
});

test('beam resolves from preset and device overrides, and modelHidden is not part of the profile', () => {
  const base = { id: 'w', type: 'light', modelId: 'ceiling-light-white', x: 0, y: 2.6, z: 0, on: true, brightness: 100 };
  assert.equal(lightProfile(base).beam, null);
  // The downlight preset carries a downward 60-degree cone.
  const downlight = { ...base, modelId: 'downlight-white' };
  const presetBeam = lightProfile(downlight).beam;
  near(presetBeam.dir[1], -1, 'downlight points straight down');
  near(presetBeam.cos, Math.cos(30 * Math.PI / 180), 'beam angle is the full cone');
  near(presetBeam.outer, Math.cos((30 + 8) * Math.PI / 180), 'soft edge sits 8 degrees outside the cone');
  assert.equal(lightProfile({ ...downlight, light: { beam: null } }).beam, null, 'explicit null turns the cone off');
  // Beam aim follows the fixture pose and its emitting-face normal (default down).
  const beam = lightProfile({ ...base, rotY: Math.PI / 2, light: { beam: { angle: 60 } } });
  near(beam.beam.dir[0], 0, 'beam x'); near(beam.beam.dir[1], -1, 'beam y'); near(beam.beam.dir[2], 0, 'beam z');
  near(beam.beam.cos, Math.cos(30 * Math.PI / 180), 'beam cos');
  near(beam.beam.outer, Math.cos((30 + 8) * Math.PI / 180), 'outer cos');
  assert.ok(Object.isFrozen(beam.beam) && Object.isFrozen(beam.beam.dir));
  // dev.light.beam wins over the legacy top-level dev.beam and the preset.
  const override = lightProfile({ ...downlight, light: { beam: { angle: 40 } } });
  near(override.beam.cos, Math.cos(20 * Math.PI / 180), 'override angle');
  // A legacy pitch key is ignored: the beam stays on the face normal.
  const legacy = lightProfile({ ...base, rotY: Math.PI / 2, light: { beam: { pitch: -30, angle: 60 } } });
  near(legacy.beam.dir[1], -1, 'legacy pitch no longer tilts the beam');
  near(legacy.beam.dir[0], 0, 'legacy pitch leaves no yaw-side tilt');
  // Wide cones are honoured: 120 degrees is a 60-degree half angle, not clamped at 89.
  const wide = lightProfile({ ...base, light: { beam: { angle: 120 } } });
  near(wide.beam.cos, Math.cos(60 * Math.PI / 180), 'wide cone half angle');
  near(wide.beam.outer, Math.cos(68 * Math.PI / 180), 'wide cone outer');
  // The ceiling (no preset beam) still accepts an override; 180 degrees is a hemisphere.
  const hemisphere = lightProfile({ ...base, light: { beam: { angle: 180 } } });
  near(hemisphere.beam.cos, 0, 'hemisphere inner edge');
  near(hemisphere.beam.outer, Math.cos(98 * Math.PI / 180), 'hemisphere soft edge');

  // Loop sweep tilts each sample's cone axis: + inwards, - outwards; only loops use it.
  const loop = { ...base, modelId: 'loop-light-strip-white', scale: { x: 2, y: 1, z: 2 } };
  const inward = lightProfile({ ...loop, light: { beam: { angle: 60, sweep: 30 } } });
  near(inward.beam.sweep, 30 * Math.PI / 180, 'inward sweep in radians');
  near(inward.beam.dir[1], -1, 'base dir stays on the face normal');
  near(inward.beam.cos, lightProfile({ ...loop, light: { beam: { angle: 60 } } }).beam.cos, 'sweep leaves the cone width alone');
  near(lightProfile({ ...loop, light: { beam: { angle: 60, sweep: -45 } } }).beam.sweep, -45 * Math.PI / 180, 'outward sweep');
  near(lightProfile({ ...loop, light: { beam: { angle: 60, sweep: 200 } } }).beam.sweep, 85 * Math.PI / 180, 'sweep clamps to 85 degrees');
  assert.equal(lightProfile({ ...base, modelId: 'light-strip-white', light: { beam: { angle: 60, sweep: 30 } } }).beam.sweep, 0, 'straight strips ignore sweep');
  assert.equal(lightProfile({ ...base, light: { beam: { angle: 60, sweep: 30 } } }).beam.sweep, 0, 'point lamps ignore sweep');
  near(lightProfile({ ...loop, light: { beam: { angle: 60 } } }).beam.sweep, 0, 'missing sweep stays on the face normal');

  const hidden = { ...base, modelHidden: true };
  assert.deepEqual(lightProfile(hidden), lightProfile(base));
  assert.equal(lightProfile({ ...base, type: 'switch' }), null);
  assert.equal(deviceModel('unknown-model'), null);
});

test('rect band rounding clamps the corner radius and carries the omitted side', () => {
  const loop = { id: 'l', type: 'light', modelId: 'loop-light-strip-white', x: 0, y: 2.6, z: 0,
    scale: { x: 2.4, y: 1, z: 1.6 } };
  const plain = lightProfile(loop);
  assert.equal(plain.form, 'strip');
  assert.equal(plain.shape, 'rect');
  assert.ok(Object.isFrozen(plain.origin) && Object.isFrozen(plain.size) && Object.isFrozen(plain.rounding));
  assert.deepEqual({ ...plain.size }, { w: 2.4, d: 1.6 });
  assert.deepEqual({ ...plain.rounding }, { radius: 0, open: 'none' });
  near(plain.origin.y, 2.6 - .078, 'loop fixture drop');

  // Radius is capped at half the shorter side: a square frame then becomes a circle.
  const rounded = lightProfile({ ...loop, light: { radius: 9, openSide: 'back' } });
  assert.deepEqual({ ...rounded.rounding }, { radius: .8, open: 'back' });
  const square = lightProfile({ ...loop, scale: { x: 1, y: 1, z: 1 }, light: { radius: 5 } });
  assert.deepEqual({ ...square.rounding }, { radius: .5, open: 'none' });
  // Junk falls back instead of breaking the render.
  const junk = lightProfile({ ...loop, light: { radius: -.4, openSide: 'diagonal' } });
  assert.deepEqual({ ...junk.rounding }, { radius: 0, open: 'none' });
  // Non-rect shapes and a rect override on another model both behave.
  assert.equal(lightProfile({ ...loop, modelId: 'light-strip-white' }).rounding, null);
  assert.deepEqual({ ...lightProfile({ ...loop, modelId: 'light-strip-white', light: { shape: 'rect', radius: .3 } }).rounding },
    { radius: .3, open: 'none' });
  near(lightSource({ ...loop, scale: { x: 2, y: 1, z: 1 } }).length, 6, 'rect perimeter');
  near(lightProfile({ ...loop, modelId: 'downlight-white' }).origin.y, 2.6 - .08, 'downlight preset drop still applies');
});

test('device-level dev.light overrides shape, size, yaw, lift and beam', () => {
  const strip = { id: 's', type: 'light', modelId: 'light-strip-white', x: 1, y: 2.5, z: -1,
    scale: { x: 4, y: 1, z: 1 }, rotY: .5 };
  const overridden = lightProfile({ ...strip, light: {
    shape: 'rect', size: { w: 2, d: 1.5 }, offsetY: -.1, yaw: .25, beam: { angle: 50 },
  } });
  assert.equal(overridden.shape, 'rect');
  assert.deepEqual({ ...overridden.size }, { w: 2, d: 1.5 });
  assert.deepEqual({ ...overridden.rounding }, { radius: 0, open: 'none' });
  near(overridden.origin.y, 2.5 - .078 - .1, 'fixture drop plus extra lift');
  near(overridden.yaw, .75, 'device yaw plus source yaw');
  assert.ok(overridden.beam && overridden.beam.dir.length === 3);

  const line = lightProfile({ ...strip, light: { shape: 'line', size: { length: 2.5 } } });
  assert.deepEqual({ ...line.size }, { length: 2.5 });
  const ring = lightProfile({ ...strip, light: { shape: 'ring', size: { r: .8 } } });
  assert.deepEqual({ ...ring.size }, { r: .8 });
  assert.equal(ring.rounding, null);
  // Unknown shapes fall back to the model preset instead of breaking render.
  assert.equal(lightProfile({ ...strip, light: { shape: 'blob' } }).shape, 'line');
});

test('3D pose rotates the fixture basis, beam axis and emissive origin', () => {
  const strip = { id: 's', type: 'light', modelId: 'light-strip-white', x: 1, y: 2, z: 3,
    scale: { x: 2, y: 1, z: 1 }, rotZ: Math.PI / 2 };
  const upright = lightProfile(strip);
  // Rz(+90°): local X (strip length) points up, local Y points -X.
  near(upright.basis.x[0], 0, 'ax x'); near(upright.basis.x[1], 1, 'ax y'); near(upright.basis.x[2], 0, 'ax z');
  near(upright.basis.y[0], -1, 'ay x'); near(upright.basis.y[1], 0, 'ay y'); near(upright.basis.y[2], 0, 'ay z');
  near(upright.basis.z[2], 1, 'az stays on Z');
  // The 0.078 drop rotates from local -Y onto world +X.
  near(upright.origin.x, 1 + .078, 'origin x follows roll');
  near(upright.origin.y, 2, 'origin y stays');
  near(upright.origin.z, 3, 'origin z stays');
  // A ring stood up against a wall: rotX = +90° puts its face normal on -Z.
  const loop = { ...strip, modelId: 'loop-light-strip-white', rotZ: 0, rotX: Math.PI / 2,
    scale: { x: 2, y: 1, z: 1 }, light: { beam: { angle: 50 } } };
  const wall = lightProfile(loop);
  near(wall.basis.z[1], -1, 'local Z rotates down');
  near(wall.basis.y[2], 1, 'local Y rotates forward');
  near(wall.origin.z, 3 - .078, 'drop rotates toward -Z');
  near(wall.beam.dir[0], 0, 'beam x'); near(wall.beam.dir[1], 0, 'beam y'); near(wall.beam.dir[2], -1, 'face points -Z');
  // Euler order YXZ: yaw spins the already tilted face around the world vertical.
  const both = lightProfile({ ...loop, rotY: Math.PI / 2 });
  near(both.beam.dir[0], -1, 'yaw turns tilted face to -X');
  near(both.beam.dir[1], 0, 'still level'); near(both.beam.dir[2], 0, 'no z left');
});

test('validateLightOverrides rejects junk and accepts sparse overrides', () => {
  assert.doesNotThrow(() => validateDevicePresentation({ type: 'light', modelId: 'loop-light-strip-white',
    light: { radius: .4, openSide: 'back', beam: { angle: 90 } } }));
  // Saves from the lab stage with a legacy pitch still validate (pitch is ignored).
  assert.doesNotThrow(() => validateDevicePresentation({ type: 'light', modelId: 'downlight-white',
    light: { beam: { pitch: -45, angle: 90 } } }));
  assert.doesNotThrow(() => validateDevicePresentation({ type: 'light', modelId: 'light-strip-white',
    light: { shape: 'ring', size: { r: 1.2 }, offsetY: -.3, yaw: .2, beam: { angle: 180 } } }));
  assert.doesNotThrow(() => validateDevicePresentation({ type: 'light', modelId: 'loop-light-strip-white',
    light: { beam: { angle: 60, sweep: -45 } } }));
  assert.doesNotThrow(() => validateDevicePresentation({ type: 'light', modelId: 'loop-light-strip-white',
    light: { beam: { angle: 60, sweep: 85 } } }));
  assert.doesNotThrow(() => validateDevicePresentation({ type: 'light', modelId: 'downlight-white' }));
  assert.doesNotThrow(() => validateDevicePresentation({ type: 'light', modelId: 'loop-light-strip-white',
    rotX: Math.PI / 2, rotZ: Math.PI / 2, rotY: 1 }));
  for (const [light, pattern] of [
    [[], /光源覆盖设置无效/], [{ nope: 1 }, /光源覆盖字段无效/],
    [{ shape: 'blob' }, /光源形态无效/], [{ size: 3 }, /光源尺寸覆盖无效/],
    [{ size: { w: 0 } }, /光源尺寸必须为正数/], [{ size: { x: 1 } }, /光源尺寸必须为正数/],
    [{ beam: {} }, /光束角/], [{ beam: { pitch: -40 } }, /光束角/],
    [{ beam: { angle: 0 } }, /光束角/], [{ beam: { angle: 181 } }, /光束角/],
    [{ beam: { angle: 60, sweep: 86 } }, /光束收放/], [{ beam: { angle: 60, sweep: -86 } }, /光束收放/],
    [{ beam: { angle: 60, sweep: 'x' } }, /光束收放/],
    [{ radius: -1 }, /圆角半径/], [{ radius: 'x' }, /圆角半径/], [{ openSide: 'up' }, /取消一边/],
    [{ offsetY: 9 }, /光源高度偏移/], [{ yaw: 'x' }, /光源转角/],
  ]) assert.throws(() => validateDevicePresentation({ type: 'light', modelId: 'downlight-white', light }), pattern);
  for (const [patch, pattern] of [[{ rotX: 'x' }, /前后倾/], [{ rotZ: NaN }, /左右倾/]]) {
    assert.throws(() => validateDevicePresentation({ type: 'light', modelId: 'loop-light-strip-white', ...patch }), pattern);
  }
  // A null override object means "no overrides" (legacy lab saves) and is kept readable.
  assert.doesNotThrow(() => validateDevicePresentation({ type: 'light', modelId: 'light-strip-white', light: null }));
  assert.ok(!('light' in normalizeDevicePresentation({ type: 'light', modelId: 'light-strip-white', light: null })));
});

test('strip installation range follows the 3-D pose and ignores a stale scale.y', () => {
  const strip = { type: 'light', modelId: 'light-strip-white', scale: { x: 1.35, y: 1, z: 1 } };
  assert.deepEqual(deviceInstallationRange(strip, 2.7), { min: .053, max: 2.7 });
  // A strip's thickness is fixed: an inflated scale.y from old uniform drags
  // must not lift the lower bound (the loop kept 5.4 from a corner resize).
  const loop = { type: 'light', modelId: 'loop-light-strip-white', scale: { x: 7.5, y: 5.4, z: 5.4 } };
  assert.deepEqual(deviceInstallationRange(loop, 2.7), { min: .053, max: 2.7 });
  near(lightProfile({ ...loop, y: 2 }).origin.y, 2 - .078, 'strip drop does not scale with scale.y');
  // Stood upright (rotZ = 90°): half the length hangs below and rises above
  // the origin, so the strip rests on the floor at y = 0.675.
  const upright = { ...strip, rotZ: Math.PI / 2 };
  near(deviceVerticalExtent(upright).below, .675, 'upright below');
  near(deviceVerticalExtent(upright).above, .675, 'upright above');
  assert.deepEqual(deviceInstallationRange(upright, 2.7), { min: .675, max: 2.025 });
  // A loop stood face-to-wall (rotX = 90°): its depth is vertical.
  const onWall = { type: 'light', modelId: 'loop-light-strip-white', scale: { x: 2, y: 1, z: .8 }, rotX: Math.PI / 2 };
  near(deviceVerticalExtent(onWall).below, .4, 'wall loop below');
  near(deviceVerticalExtent(onWall).above, .4, 'wall loop above');
  assert.deepEqual(deviceInstallationRange(onWall, 2.7), { min: .4, max: 2.3 });
  // Yaw alone never changes the vertical extent.
  const yawed = { ...strip, rotY: 1.1, scale: { x: 4, y: 1, z: 1 } };
  assert.deepEqual(deviceInstallationRange(yawed, 2.7), { min: .053, max: 2.7 });
  // Non-strip models keep their v1.0.7 bounds scaled by scale.y.
  assert.deepEqual(deviceInstallationRange({ type: 'light', modelId: 'ceiling-light-white', scale: { x: 1, y: 2, z: 1 } }, 2.7),
    { min: .18, max: 2.7 });
});
