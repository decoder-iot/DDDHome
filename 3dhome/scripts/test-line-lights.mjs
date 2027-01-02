import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  LINE_SLOTS, LINE_SEGMENTS, lineUniforms, lineSources, lineShapeOf, linePointAt, lineWorldPoint,
  activeLineSources, upsertLineSource, removeLineSource, clearLineSources, pruneLineSources, writeLineUniforms,
  lineBeamDirAt,
} from '../js/renderer/lighting/light-lines.js';
import { lightProfile } from '../js/domain/devices/light-profile.js';
import { poseBasis } from '../js/domain/pose.js';

const near = (a, b, id, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, id + ': ' + a + ' ≈ ' + b);
const makeProfile = (over = {}) => ({ shape: 'line', size: { length: 4 }, origin: { x: 1, y: 2.5, z: -1 },
  yaw: 0, beam: null, power: 1, level: 1, ...over });
const white = () => new THREE.Color(1, 1, 1);

test('line-family profiles map to shader shape parameters', () => {
  const line = { id: 'l', type: 'light', modelId: 'light-strip-white', x: 1, y: 2.5, z: -1,
    scale: { x: 4, y: 1, z: 1 }, rotY: .3 };
  assert.deepEqual(lineShapeOf(lightProfile(line)), { shapeCode: 0, a: 4, b: 0, round: 0, open: 0 });
  const rect = lightProfile({ ...line, modelId: 'loop-light-strip-white', scale: { x: 2.4, y: 1, z: 1.6 } });
  assert.deepEqual(lineShapeOf(rect), { shapeCode: 1, a: 2.4, b: 1.6, round: 0, open: 0 });
  // Rounded corner carries (radius - band/2) to the centreline; open side is a 0-4 code.
  const rounded = lightProfile({ ...line, modelId: 'loop-light-strip-white', scale: { x: 2, y: 1, z: 1 },
    light: { radius: .5, openSide: 'back' } });
  assert.deepEqual(lineShapeOf(rounded), { shapeCode: 1, a: 2, b: 1, round: .47, open: 3 });
  const ring = lightProfile({ ...line, light: { shape: 'ring', size: { r: 1 } } });
  assert.deepEqual(lineShapeOf(ring), { shapeCode: 2, a: 1, b: 1, round: 0, open: 0 });
});

test('linePointAt matches the historical sample geometry for line, rect and ring', () => {
  // line: centred on the origin along local X
  assert.deepEqual(linePointAt(0, 4, 0, 0, 0.25), [-1, 0]);
  assert.deepEqual(linePointAt(0, 4, 0, 0, 0.75), [1, 0]);
  // rect 2.4 x 1.6: inner rails at ±(w/2 - .03), ±(d/2 - .03)
  const hw = 1.2 - .03, hd = .8 - .03, perimeter = 4 * (hw + hd);
  const start = linePointAt(1, 2.4, 1.6, 0, 0);
  near(start[0], -hw, 'rect start x'); near(start[1], -hd, 'rect start z');
  const corner = linePointAt(1, 2.4, 1.6, 0, 2 * hw / perimeter);
  near(corner[0], hw, 'rect corner x'); near(corner[1], -hd, 'rect corner z');
  // ring r = 1: t = 0 at +X, t = .25 at +Z
  const r0 = linePointAt(2, 1, 0, 0, 0);
  near(r0[0], 1, 'ring 0 x'); near(r0[1], 0, 'ring 0 z');
  const r1 = linePointAt(2, 1, 0, 0, .25);
  near(r1[0], 0, 'ring 25 x'); near(r1[1], 1, 'ring 25 z');
  // yaw maps local +X onto world (cos yaw, -sin yaw)
  const turned = linePointAt(0, 4, 0, Math.PI / 2, 0.75);
  near(turned[0], 0, 'yaw x'); near(turned[1], -1, 'yaw z');
});

test('rect band centreline rounds corners, closes into a circle and opens one side', () => {
  // 2 × 2 frame: centreline hw = hd = 0.97, corner radius rc = 0.5.
  const hw = 1 - .03, rc = .5;
  const start = linePointAt(1, 2, 2, 0, 0, rc, 0);
  near(start[0], -hw + rc, 'rounded start x'); near(start[1], -hw, 'rounded start z');
  for (let i = 0; i < 200; i++) {
    const [x, z] = linePointAt(1, 2, 2, 0, i / 200, rc, 0);
    const onStraight = Math.abs(x) <= hw - rc + 1e-9 || Math.abs(z) <= hw - rc + 1e-9;
    const onArc = Math.abs(Math.hypot(Math.abs(x) - (hw - rc), Math.abs(z) - (hw - rc)) - rc) < 1e-6;
    assert.ok(onStraight || onArc, `sample ${i} stays on the rounded outline: ${x}, ${z}`);
  }
  // A square frame at the maximum radius is a true circle (centreline r = 0.5 - 0.03).
  const circleR = .5 - .03;
  for (let i = 0; i < 64; i++) {
    const [x, z] = linePointAt(1, 1, 1, 0, i / 64, .5, 0);
    near(Math.hypot(x, z), circleR, 'square frame at max radius is a circle');
  }
  // Omitting the back (+Z) side removes the back midpoint but ends on the back line.
  const closedBack = Math.min(...Array.from({ length: 256 }, (_, i) => {
    const [x, z] = linePointAt(1, 2, 2, 0, i / 256, .3, 0); return Math.hypot(x, z - hw);
  }));
  const openBack = Math.min(...Array.from({ length: 256 }, (_, i) => {
    const [x, z] = linePointAt(1, 2, 2, 0, i / 256, .3, 3); return Math.hypot(x, z - hw);
  }));
  assert.ok(closedBack < .05, 'closed loop passes near the back midpoint');
  assert.ok(openBack > .5, 'omitted back side skips its midpoint');
  let maxZ = -Infinity, minZ = Infinity;
  for (let i = 0; i < 512; i++) {
    maxZ = Math.max(maxZ, linePointAt(1, 2, 2, 0, i / 512, .3, 3)[1]);
    minZ = Math.min(minZ, linePointAt(1, 2, 2, 0, i / 512, .3, 1)[1]);
  }
  assert.ok(maxZ > hw - .05 && maxZ <= hw + 1e-9, 'back-open run stays inside and reaches the back line');
  assert.ok(minZ < -hw + .05 && minZ >= -hw - 1e-9, 'front-open run reaches the front line');
  // Omitting the right (+X) side mirrors in x: rounded sample count still covers the other three sides.
  let maxX = -Infinity;
  for (let i = 0; i < 512; i++) maxX = Math.max(maxX, linePointAt(1, 2, 2, 0, i / 512, .3, 2)[0]);
  assert.ok(maxX > hw - .05 && maxX <= hw + 1e-9, 'right-open run reaches the right line');
  // Ellipse (ring shape with b > 0) keeps rx/rz separate; b = 0 stays a circle.
  near(linePointAt(2, 2, 1, 0, 0)[0], 2, 'ellipse rx');
  near(linePointAt(2, 2, 1, 0, .25)[1], 1, 'ellipse rz');
});

test('uniform block reflects active strips in stable order', () => {
  clearLineSources();
  assert.equal(LINE_SEGMENTS, 48);
  const a = upsertLineSource({ key: 'a', profile: makeProfile(), color: new THREE.Color(1, .5, .25),
    rawIntensity: 6, floorId: 'floor', sourceId: 'a' });
  const b = upsertLineSource({ key: 'b', profile: makeProfile({ shape: 'rect', size: { w: 2, d: 1.2 }, origin: { x: -2, y: 2, z: 3 },
    yaw: .5, beam: { dir: [0, -1, 0], cos: .8, outer: .72 } }), color: white(), rawIntensity: 4, floorId: 'floor', sourceId: 'b' });
  a.current = 2.5; b.current = 3;
  assert.equal(writeLineUniforms(), 2);
  assert.equal(lineUniforms.uLineCount.value, 2);
  assert.deepEqual(lineUniforms.uLineOrigin.value[0].toArray(), [1, 2.5, -1]);
  assert.deepEqual(lineUniforms.uLineShape.value[0].toArray(), [0, 4, 0, 0]);
  near(lineUniforms.uLineColor.value[0].x, 1, 'color r');
  near(lineUniforms.uLineColor.value[0].y, .5, 'color g');
  near(lineUniforms.uLinePower.value[0], 2.5, 'power', 1e-6);
  assert.deepEqual(lineUniforms.uLineShape.value[1].toArray(), [1, 2, 1.2, 0]);
  // A legacy yaw-only profile still maps onto the basis uniforms.
  near(lineUniforms.uLineAxisX.value[1].x, Math.cos(.5), 'legacy axis x x');
  near(lineUniforms.uLineAxisX.value[1].z, -Math.sin(.5), 'legacy axis x z');
  near(lineUniforms.uLineAxisZ.value[1].x, Math.sin(.5), 'legacy axis z x');
  near(lineUniforms.uLineAxisZ.value[1].z, Math.cos(.5), 'legacy axis z z');
  assert.deepEqual(lineUniforms.uLineAxisX.value[0].toArray(), [1, 0, 0]);
  assert.deepEqual(lineUniforms.uLineAxisZ.value[0].toArray(), [0, 0, 1]);
  near(lineUniforms.uLineBeamCos.value[1], .8, 'beam cos', 1e-6);
  near(lineUniforms.uLineBeamOuter.value[1], .72, 'beam outer', 1e-6);
  near(lineUniforms.uLineBeamDir.value[1].y, -1, 'beam dir');
  assert.equal(lineUniforms.uLineBeamCos.value[0], -2, 'no beam = omnidirectional');
  assert.equal(lineUniforms.uLineBeamOuter.value[0], -2, 'no beam = no soft edge');
  assert.deepEqual(lineUniforms.uLineExtra.value[1].toArray(), [0, 0, 0, 0], 'unrounded band');
});

test('3D pose basis matches three.js YXZ and maps strip samples into world space', () => {
  const x = Math.PI / 3, y = Math.PI / 2, z = Math.PI / 6;
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, z, 'YXZ')).elements;
  const basis = poseBasis(x, y, z);
  for (let i = 0; i < 3; i++) {
    near(basis.x[i], m[0 + i], 'axis x vs three');
    near(basis.y[i], m[4 + i], 'axis y vs three');
    near(basis.z[i], m[8 + i], 'axis z vs three');
  }
  // Vertical wall strip: local X points up, so the light band stands upright.
  clearLineSources();
  const upright = { id: 'u', type: 'light', modelId: 'light-strip-white', x: 1, y: 1.5, z: -2,
    scale: { x: 2, y: 1, z: 1 }, rotZ: Math.PI / 2 };
  const up = lightProfile(upright);
  const src = upsertLineSource({ key: 'u', profile: up, color: white(), rawIntensity: 6, floorId: 'f', sourceId: 'u' });
  src.current = 6;
  writeLineUniforms();
  near(lineUniforms.uLineAxisX.value[0].y, 1, 'uniform axis X up', 1e-9);
  near(lineUniforms.uLineOrigin.value[0].x, 1 + .078, 'uniform origin follows roll', 1e-9);
  const top = lineWorldPoint(0, 2, 0, up.origin, up.basis, 1);
  const bottom = lineWorldPoint(0, 2, 0, up.origin, up.basis, 0);
  near(top[1] - bottom[1], 2, 'vertical strip spans 2 m in height');
  near(top[0], up.origin.x, 'upright strip keeps x');
  near(bottom[2], up.origin.z, 'upright strip keeps z');
  // Ring stood up against a wall (rotX = 90°): every sample shares one world Z plane.
  const ring = lightProfile({ ...upright, modelId: 'loop-light-strip-white', rotZ: 0, rotX: Math.PI / 2,
    scale: { x: 2, y: 1, z: 2 } });
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < 64; i++) {
    const p = lineWorldPoint(1, 2, 2, ring.origin, ring.basis, i / 64);
    near(p[2], ring.origin.z, 'wall-facing ring keeps one Z plane');
    minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
  }
  assert.ok(minY < ring.origin.y - .9 && maxY > ring.origin.y + .9, 'ring face spans vertically');
  // Cleared slots return to the identity basis.
  clearLineSources();
  assert.deepEqual(lineUniforms.uLineAxisX.value[0].toArray(), [1, 0, 0]);
  assert.deepEqual(lineUniforms.uLineAxisZ.value[0].toArray(), [0, 0, 1]);
});

test('loop beam sweep tilts each sample toward (+) or away (-) from the loop axis', () => {
  clearLineSources();
  const ringProfile = makeProfile({ shape: 'ring', size: { r: 1 }, origin: { x: 0, y: 2, z: 0 },
    basis: poseBasis(0, 0, 0), beam: { dir: [0, -1, 0], cos: .5, outer: .3, sweep: Math.PI / 4 } });
  const half = Math.SQRT1_2;
  const at0 = lineBeamDirAt(ringProfile, 0);
  near(at0[0], -half, 'ring sample at +X tilts inward (-X)', 1e-3); near(at0[1], -half, 'stays down', 1e-3); near(at0[2], 0, 'no z', .02);
  const atQuarter = lineBeamDirAt(ringProfile, .25);
  near(atQuarter[0], 0, 'quarter sample x', .02); near(atQuarter[2], -half, 'sample at +Z tilts inward (-Z)', 1e-3);
  const outward = { ...ringProfile, beam: { ...ringProfile.beam, sweep: -Math.PI / 6 } };
  const out0 = lineBeamDirAt(outward, 0);
  near(out0[0], .5, 'outward sweep tilts toward +X', 1e-3); near(out0[1], -Math.sqrt(3) / 2, 'outward keeps the downward cone', 1e-3);
  // Rect: the front edge midpoint tilts toward +Z (the interior), not sideways.
  const rectProfile = makeProfile({ shape: 'rect', size: { w: 2, d: 1 }, origin: { x: 0, y: 2, z: 0 },
    basis: poseBasis(0, 0, 0), beam: { dir: [0, -1, 0], cos: .5, outer: .3, sweep: Math.PI / 6 } });
  const hw = 1 - .03, hd = .5 - .03, perimeter = 4 * (hw + hd);
  const front = lineBeamDirAt(rectProfile, hw * .5 / perimeter);
  near(front[0], 0, 'front edge stays centered'); near(front[1], -Math.sqrt(3) / 2, 'front tilts down', 1e-3); near(front[2], .5, 'front tilts inward (+Z)', 1e-3);
  // Sweep 0, a straight strip and a beam-less profile all keep the face normal.
  assert.deepEqual(lineBeamDirAt({ ...ringProfile, beam: { dir: [0, -1, 0], cos: .5, outer: .3, sweep: 0 } }, 0), [0, -1, 0]);
  assert.deepEqual(lineBeamDirAt(makeProfile({ beam: { dir: [0, -1, 0], cos: .5, outer: .3, sweep: 1 } }), 0), [0, -1, 0]);
  assert.equal(lineBeamDirAt(makeProfile(), 0), null);
  // Tilt follows the fixture pose: a wall-facing ring sweeps within its own plane.
  const wallRing = { ...ringProfile, basis: poseBasis(Math.PI / 2, 0, 0), beam: { dir: [0, 0, -1], cos: .5, outer: .3, sweep: Math.PI / 4 } };
  const wall0 = lineBeamDirAt(wallRing, 0);
  near(wall0[0], -half, 'wall ring tilts inward along -X', .02); near(wall0[2], -half, 'wall ring keeps its -Z face normal', .02);
  // The uniform carries the signed radians and clears with the source block.
  const dev = { id: 'sw', type: 'light', modelId: 'loop-light-strip-white', x: 0, y: 2.6, z: 0,
    scale: { x: 2, y: 1, z: 2 }, light: { beam: { angle: 60, sweep: -30 } } };
  const src = upsertLineSource({ key: 'sw', profile: lightProfile(dev), color: white(), rawIntensity: 6, floorId: 'f', sourceId: 'sw' });
  src.current = 6;
  writeLineUniforms();
  near(lineUniforms.uLineBeamSweep.value[0], -30 * Math.PI / 180, 'uniform carries sweep radians', 1e-6);
  src.current = 0; src.target = 0; src.rawIntensity = 0;
  writeLineUniforms();
  near(lineUniforms.uLineBeamSweep.value[0], 0, 'inactive slot resets sweep');
  clearLineSources();
});

test('rounded and open rect bands reach the shader via uLineExtra', () => {
  clearLineSources();
  const dev = { id: 'l', type: 'light', modelId: 'loop-light-strip-white', x: 0, y: 2.6, z: 0,
    scale: { x: 2, y: 1, z: 1 }, light: { radius: .5, openSide: 'left' } };
  const src = upsertLineSource({ key: 'l', profile: lightProfile(dev), color: white(), rawIntensity: 6,
    floorId: 'f', sourceId: 'l' });
  src.current = 12;
  writeLineUniforms();
  assert.deepEqual(lineUniforms.uLineShape.value[0].toArray(), [1, 2, 1, 0]);
  assert.deepEqual(lineUniforms.uLineExtra.value[0].toArray(), [.47, 4, 0, 0]);
  // A beam without `outer` falls back to the historical fixed soft edge.
  const legacy = upsertLineSource({ key: 'm', profile: makeProfile({ beam: { dir: [0, -1, 0], cos: .8 } }),
    color: white(), rawIntensity: 6, floorId: 'f', sourceId: 'm' });
  legacy.current = 1;
  writeLineUniforms();
  near(lineUniforms.uLineBeamOuter.value[1], .5, 'legacy soft edge', 1e-6);
});

test('slots are capped at LINE_SLOTS and inactive strips leave the block', () => {
  clearLineSources();
  const records = [];
  for (let i = 0; i < LINE_SLOTS + 3; i++) {
    const src = upsertLineSource({ key: 's' + i, profile: makeProfile(), color: white(), rawIntensity: 6,
      floorId: 'floor', sourceId: 's' + i });
    src.current = src.target = 1;
    records.push(src);
  }
  assert.equal(activeLineSources().length, LINE_SLOTS);
  assert.equal(writeLineUniforms(), LINE_SLOTS);
  assert.equal(lineUniforms.uLineCount.value, LINE_SLOTS);
  near(lineUniforms.uLinePower.value[LINE_SLOTS - 1], 1, 'last slot powered', 1e-6);
  for (const src of records) { src.rawIntensity = 0; src.current = 0; src.target = 0; }
  assert.equal(activeLineSources().length, 0);
  writeLineUniforms();
  assert.equal(lineUniforms.uLineCount.value, 0);
  assert.equal(lineUniforms.uLinePower.value.every(v => v === 0), true);
  assert.equal(lineUniforms.uLineBeamOuter.value.every(v => v === -2), true);
  assert.equal(lineUniforms.uLineExtra.value.every(v => v.x === 0 && v.y === 0), true);
  pruneLineSources();
  assert.equal(lineSources.size, 0);
});

test('all-floor handoff keeps the fading record and raw 0 still fades out', () => {
  clearLineSources();
  const profile = makeProfile();
  const a = upsertLineSource({ key: 'x', profile, color: white(), rawIntensity: 6, floorId: 'floor1', sourceId: 'x' });
  a.current = 4; a.target = 4;
  // All-floor mode qualifies the key; floorId/sourceId stay identical.
  const moved = upsertLineSource({ key: 'all:floor1:x', profile, color: white(), rawIntensity: 6, floorId: 'floor1', sourceId: 'x' });
  assert.equal(moved, a, 'same record re-keyed');
  assert.equal(lineSources.has('x'), false);
  assert.equal(moved.current, 4);
  moved.rawIntensity = 0;
  assert.equal(activeLineSources().length, 1, 'still fading out, not dropped');
  moved.current = moved.target = 0;
  assert.equal(activeLineSources().length, 0);
  pruneLineSources();
  assert.equal(lineSources.has('all:floor1:x'), false);

  const removed = upsertLineSource({ key: 'r', profile, color: white(), rawIntensity: 6, floorId: 'floor', sourceId: 'r' });
  assert.equal(removeLineSource(removed.key), true);
  assert.equal(lineSources.size, 0);
  clearLineSources();
  assert.equal(lineUniforms.uLineCount.value, 0);
});
