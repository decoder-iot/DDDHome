import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeAngleRad } from '../js/utils.js';

const TAU = Math.PI * 2;
const quarter = Math.PI / 2;
const toDeg = rad => Number(((rad * 180) / Math.PI).toFixed(1));

function assertClose(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${message}: ${actual} != ${expected}`);
}

test('four quarter turns wrap back to 0° instead of accumulating to 360°', () => {
  let angle = 0;
  const displayed = [];
  for (let turn = 0; turn < 8; turn++) {
    angle = normalizeAngleRad(angle + quarter);
    assert.ok(angle >= 0 && angle < TAU, `turn ${turn + 1} left [0, 2π): ${angle}`);
    displayed.push(toDeg(angle));
  }
  assert.deepEqual(displayed, [90, 180, 270, 0, 90, 180, 270, 0]);
});

test('any starting angle returns to itself after four quarter turns', () => {
  for (const startDeg of [0, 30, 90, 180, 270, 359.9]) {
    let angle = normalizeAngleRad((startDeg * Math.PI) / 180);
    for (let turn = 0; turn < 4; turn++) angle = normalizeAngleRad(angle + quarter);
    assertClose(toDeg(angle), startDeg, `starting from ${startDeg}°`);
  }
});

test('negative and multi-turn angles wrap into [0, 2π)', () => {
  assertClose(normalizeAngleRad(-quarter), 3 * quarter, '-90°');
  assertClose(normalizeAngleRad(-TAU), 0, '-360°');
  assertClose(normalizeAngleRad(TAU + quarter), quarter, '450°');
  assertClose(normalizeAngleRad(TAU * 7 - quarter), 3 * quarter, 'many turns minus 90°');
});

test('float residue right below 2π snaps to 0°', () => {
  assert.equal(normalizeAngleRad(TAU - 5e-10), 0);
  assert.equal(normalizeAngleRad(TAU), 0);
  assert.equal(toDeg(normalizeAngleRad(4 * quarter)), 0);
});

test('repeated quarter turns stay bounded', () => {
  let angle = 0;
  for (let turn = 0; turn < 1000; turn++) {
    angle = normalizeAngleRad(angle + quarter);
    assert.ok(angle >= 0 && angle < TAU, `turn ${turn + 1} escaped [0, 2π)`);
  }
  assert.equal(toDeg(angle), 0); // 1000 × 90° = 250 full turns
  angle = normalizeAngleRad(angle + quarter);
  assert.equal(toDeg(angle), 90);
});

test('non-finite input is not silently turned into zero', () => {
  assert.ok(Number.isNaN(normalizeAngleRad(NaN)));
  assert.equal(normalizeAngleRad(Infinity), Infinity);
  assert.equal(normalizeAngleRad(-Infinity), -Infinity);
});
