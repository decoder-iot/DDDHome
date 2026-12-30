import * as THREE from 'three';
import { group, face, turned, mesh, box, cyl, white, pearl, mist, inset } from '../../renderer/geometry/white-parts.js';

// Wall sensors face +Z. Keep the temperature display symbolic: the live
// reading belongs to the device label, not the model.
function temperature() {
  const root = group();
  face(root, mist, .129, .082, .014, 0, 0, -.011, .022, .005);
  face(root, white, .14, .092, .024, 0, 0, .004, .026, .009);
  face(root, mist, .104, .062, .004, -.006, 0, .016, .016, .0015);
  face(root, pearl, .097, .055, .002, -.006, 0, .018, .013, .0008);
  face(root, inset, .007, .03, .002, -.032, .003, .019, .003, .0008);
  cyl(root, inset, .007, .007, .002, -.032, -.011, .0192, 16).rotation.x = Math.PI / 2;
  for (const x of [-.005, .017]) face(root, inset, .016, .004, .002, x, 0, .019, .0018, .0008);
  for (const y of [-.011, 0, .011]) {
    cyl(root, inset, .0025, .0025, .002, .056, y, .016, 12).rotation.x = Math.PI / 2;
  }
  return root;
}

function motion() {
  const root = group();
  const housing = group(root);
  housing.rotation.x = Math.PI / 2;
  cyl(housing, mist, .038, .036, .016, 0, -.02, 0);
  turned(housing, white, [[0,-.013], [.042,-.013], [.047,-.01], [.048,-.005],
    [.048,.011], [.045,.018], [.039,.021], [.031,.021], [.029,.017], [0,.017]]);
  cyl(housing, inset, .031, .031, .006, 0, .017, 0);
  const lens = mesh(housing, new THREE.SphereGeometry(.028, 24, 14), pearl, 0, .02, 0);
  lens.scale.y = .72;
  return root;
}

function contact() {
  const root = group();
  for (const [x, w, h, d, mark] of [[-.016, .042, .09, .024, -.004], [.025, .024, .066, .02, .021]]) {
    face(root, mist, w - .004, h - .004, .009, x, 0, -.009, w / 2 - .003, .003);
    face(root, white, w, h, d, x, 0, d / 2 - .006, w / 2 - .001, .007);
    face(root, inset, .009, .003, .002, mark, 0, d - .006, .0014, .0007);
  }
  return root;
}

function smoke() {
  const root = group();
  cyl(root, mist, .072, .072, .012, 0, -.006, 0);
  cyl(root, white, .08, .076, .02, 0, -.021, 0, 32);
  cyl(root, inset, .062, .062, .018, 0, -.039, 0, 32);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    cyl(root, pearl, .004, .004, .018, .064 * Math.sin(a), -.039, .064 * Math.cos(a), 8);
  }
  cyl(root, white, .073, .066, .012, 0, -.053, 0, 32);
  cyl(root, mist, .024, .022, .003, 0, -.0605, 0);
  return root;
}

// Wall-mounted utility meters face +Z like the temperature sensor. Their
// displays stay symbolic: live readings belong to labels and detail cards.
function electricityMeter() {
  const root = group();
  face(root, mist, .176, .096, .01, 0, 0, -.014, .01);
  face(root, pearl, .17, .104, .036, 0, 0, .004, .02);
  face(root, white, .158, .092, .008, 0, 0, .023, .016);
  face(root, inset, .116, .032, .004, -.018, .014, .0265, .005, .002);
  box(root, inset, .009, .017, .002, .048, .014, .0265);
  for (const y of [-.012, -.03]) cyl(root, inset, .006, .006, .002, .062, y, .0265, 16).rotation.x = Math.PI / 2;
  face(root, mist, .16, .026, .012, 0, -.044, .012, .006);
  return root;
}

function gasMeter() {
  const root = group();
  face(root, mist, .164, .104, .01, 0, 0, -.013, .01);
  face(root, pearl, .152, .114, .034, 0, 0, .004, .018);
  face(root, inset, .088, .03, .004, 0, .021, .0215, .005, .002);
  face(root, white, .15, .03, .006, 0, -.021, .019, .012);
  for (const x of [-.086, .086]) {
    const stub = cyl(root, mist, .017, .017, .026, x, 0, .004, 20);
    stub.rotation.z = Math.PI / 2;
  }
  cyl(root, inset, .007, .007, .002, .052, .021, .0225, 16).rotation.x = Math.PI / 2;
  return root;
}

function airQualityMonitor() {
  const root = group();
  face(root, mist, .096, .096, .012, 0, 0, -.012, .016);
  face(root, pearl, .092, .092, .026, 0, 0, .004, .024);
  face(root, white, .088, .088, .008, 0, 0, .021, .02);
  face(root, inset, .066, .048, .004, 0, .015, .025, .008, .002);
  for (let i = 0; i < 3; i++) box(root, mist, .058, .005, .003, 0, -.021 + i * .009, .0245);
  return root;
}

// Kitchen gas detector: a vented square with a status dot, distinct from smoke.
function gasSafety() {
  const root = group();
  face(root, mist, .1, .1, .012, 0, 0, -.012, .016);
  face(root, pearl, .096, .096, .024, 0, 0, .006, .022);
  for (let i = 0; i < 4; i++) box(root, mist, .066, .007, .004, 0, -.021 + i * .014, .019);
  cyl(root, inset, .008, .008, .004, .034, .034, .019, 16).rotation.x = Math.PI / 2;
  return root;
}

// Floor puck with exposed sensing contacts under sinks and by water heaters.
function waterLeak() {
  const root = group();
  cyl(root, mist, .032, .034, .008, 0, .004, 0, 28);
  turned(root, pearl, [[.03, 0], [.032, .004], [.032, .018], [.028, .022], [0, .022]]);
  cyl(root, inset, .006, .006, .002, 0, .023, 0, 16);
  for (const side of [-1, 1]) {
    cyl(root, inset, .004, .004, .007, side * .034, .012, 0, 12).rotation.z = Math.PI / 2;
  }
  return root;
}

// Temperature and humidity in one shell: two windows instead of one display.
function climateCombo() {
  const root = group();
  face(root, mist, .128, .086, .012, 0, 0, -.01, .018);
  face(root, white, .13, .09, .022, 0, 0, .004, .024);
  face(root, inset, .04, .05, .003, -.032, 0, .0165, .006, .0015);
  face(root, inset, .04, .05, .003, .018, 0, .0165, .006, .0015);
  for (const y of [-.014, 0, .014]) {
    cyl(root, inset, .0025, .0025, .002, .052, y, .0145, 12).rotation.x = Math.PI / 2;
  }
  return root;
}

export const models = {
  'temperature-sensor': temperature,
  'motion-sensor': motion,
  'contact-sensor': contact,
  'smoke-sensor': smoke,
  'electricity-meter': electricityMeter,
  'gas-meter': gasMeter,
  'air-quality-monitor': airQualityMonitor,
  'gas-safety-sensor': gasSafety,
  'water-leak-sensor': waterLeak,
  'climate-sensor': climateCombo,
};
