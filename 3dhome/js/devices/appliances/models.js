import * as THREE from 'three';
import { group, face, turned, mesh, box, cyl, slab, white, pearl, mist, inset } from '../../renderer/geometry/white-parts.js';

// The two ceiling appliances expose their fascia on both sides for the
// cutaway house and plan cameras. A single set of parts spans the housing.
function bathHeater() {
  const root = group();
  const body = group(root, 0, -.0475, 0);
  slab(body, mist, .57, .055, .27, 0, 0, 0, .023);
  for (const y of [-.029, .029]) slab(body, white, .6, .02, .3, 0, y, 0, .024, .006);
  // Frosted panel, return grille and the long warm-air louvre.
  slab(body, mist, .249, .084, .25, -.149, 0, 0, .018, .003);
  slab(body, white, .233, .095, .234, -.149, 0, 0, .013, .006);
  slab(body, inset, .268, .084, .162, .139, 0, -.044, .013, .003);
  for (let i = -4; i <= 4; i++) {
    box(body, pearl, .253, .09, .009, .139, 0, -.044 + i * .017);
  }
  slab(body, inset, .268, .084, .066, .139, 0, .092, .015, .003);
  slab(body, pearl, .246, .094, .029, .139, 0, .092, .01, .004);
  return root;
}

function exhaustFan() {
  const root = group();
  const body = group(root, 0, -.035, 0);
  slab(body, white, .3, .046, .3, 0, 0, 0, .031, .01);
  cyl(body, inset, .131, .131, .05, 0, 0, 0, 40);
  turned(body, pearl, [[.118,-.028], [.122,-.034], [.129,-.034], [.136,-.028],
    [.136,.028], [.129,.034], [.122,.034], [.118,.028], [.118,-.028]], 40);
  const blade = new THREE.Shape();
  blade.moveTo(-.015, .018);
  blade.quadraticCurveTo(.001, .056, -.043, .083);
  blade.bezierCurveTo(-.071, .101, .026, .13, .039, .088);
  blade.quadraticCurveTo(.05, .044, .011, .018);
  blade.closePath();
  const vane = new THREE.ExtrudeGeometry(blade, { depth: .058, bevelEnabled: false, curveSegments: 5 });
  vane.translate(0, 0, -.029).rotateX(-Math.PI / 2);
  for (let i = 0; i < 5; i++) mesh(body, vane, pearl).rotation.y = i * 2 * Math.PI / 5;
  turned(body, white, [[.083,-.033], [.088,-.033], [.088,.033], [.083,.033], [.083,-.033]], 40);
  cyl(body, mist, .037, .037, .063, 0, 0, 0);
  cyl(body, white, .031, .031, .07, 0, 0, 0);
  return root;
}

function airPurifier() {
  const root = group();
  slab(root, mist, .281, .024, .281, 0, .012, 0, .05);
  slab(root, pearl, .315, .29, .315, 0, .165, 0, .048, .012);
  for (let side = 0; side < 4; side++) {
    const intake = group(root);
    intake.rotation.y = side * Math.PI / 2;
    for (let i = -6; i <= 6; i++) box(intake, mist, .008, .21, .003, i * .016, .165, .157);
  }
  slab(root, mist, .31, .012, .31, 0, .311, 0, .048, .004);
  slab(root, white, .32, .29, .314, 0, .46, 0, .052, .012);
  cyl(root, mist, .048, .048, .003, 0, .499, .1575).rotation.x = Math.PI / 2;
  cyl(root, inset, .041, .041, .002, 0, .499, .159).rotation.x = Math.PI / 2;
  // Radial outlet slots follow the rounded cap, not the lower skirt.
  slab(root, pearl, .32, .03, .32, 0, .618, 0, .052, .009);
  cyl(root, inset, .135, .135, .013, 0, .629, 0, 48);
  for (let i = 0; i < 36; i++) {
    const spoke = group(root);
    spoke.rotation.y = i * 2 * Math.PI / 36;
    box(spoke, pearl, .006, .006, .104, 0, .636, .085).rotation.y = .24;
  }
  cyl(root, white, .039, .044, .009, 0, .6355, 0, 32);
  return root;
}

function smartPlug() {
  const root = group();
  face(root, mist, .078, .078, .011, 0, 0, -.0055, .008, .003);
  face(root, pearl, .086, .086, .014, 0, 0, .005, .01, .004);
  face(root, white, .08, .08, .007, 0, 0, .011, .008, .003);
  for (const side of [-1, 1]) {
    face(root, inset, .0045, .011, .002, side * .011, .024, .014, .002, .0006);
    face(root, inset, .0045, .012, .002, side * .012, -.01, .014, .002, .0006).rotation.z = side * Math.PI / 6;
  }
  face(root, inset, .0045, .011, .002, 0, .006, .014, .002, .0006);
  face(root, mist, .026, .009, .002, 0, -.029, .014, .004, .0008);
  face(root, pearl, .022, .006, .002, 0, -.029, .015, .003, .0008);
  cyl(root, inset, .0015, .0015, .001, .021, -.029, .0145, 12).rotation.x = Math.PI / 2;
  return root;
}

// Dome camera on a wall plate; the lens and status LED face +Z.
function camera() {
  const root = group();
  face(root, mist, .084, .084, .012, 0, 0, -.014, .014);
  turned(root, pearl, [[0, -.008], [.036, -.008], [.044, 0], [.044, .026], [.038, .034], [0, .034]]);
  cyl(root, inset, .02, .022, .01, 0, .006, .0365, 24).rotation.x = Math.PI / 2;
  cyl(root, white, .026, .024, .006, 0, .006, .041, 24).rotation.x = Math.PI / 2;
  cyl(root, inset, .005, .005, .004, .028, .022, .037, 12).rotation.x = Math.PI / 2;
  return root;
}

// Countertop purifier: filter columns in a slim tower, tank and spout on top.
// Filter and heating indicators stay dynamic on the card, not the shell.
function waterPurifier() {
  const root = group();
  slab(root, mist, .224, .018, .204, 0, .009, 0, .03);
  slab(root, pearl, .212, .3, .192, 0, .168, 0, .036, .01);
  box(root, inset, .186, .005, .004, 0, .21, .097);
  slab(root, white, .2, .012, .18, 0, .324, 0, .03);
  turned(root, pearl, [[0, .326], [.078, .326], [.086, .334], [.086, .396], [.072, .414], [0, .414]], 40);
  turned(root, inset, [[0, .33], [.062, .33], [.068, .336], [.068, .388], [.058, .4], [0, .4]], 40);
  const spout = group(root, .062, .408, 0);
  spout.rotation.x = Math.PI / 2;
  cyl(spout, white, .014, .011, .07, 0, 0, .03, 16);
  turned(root, white, [[.016, .408], [.02, .412], [.02, .43], [.016, .434], [0, .434], [0, .408]], 24);
  return root;
}

export const models = {
  'bath-heater': bathHeater,
  'air-purifier': airPurifier,
  'exhaust-fan': exhaustFan,
  'smart-plug': smartPlug,
  'camera': camera,
  'water-purifier': waterPurifier,
};
