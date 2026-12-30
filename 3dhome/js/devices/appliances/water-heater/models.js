import { group, face, turned, box, cyl, white, pearl, mist, inset } from '../../../renderer/geometry/white-parts.js';

// Wall-mounted gas heater: flue on top, temperature display low on the front.
// The shell straddles y=0 so wall mounting keeps it clear of floor and ceiling.
function gasWaterHeater() {
  const root = group();
  face(root, pearl, .42, .53, .17, 0, -.01, 0, .03);
  face(root, white, .38, .49, .016, 0, -.01, .088, .022, .004);
  face(root, inset, .17, .05, .006, 0, .16, .099, .008, .002);
  box(root, mist, .3, .028, .006, 0, -.2, .098);
  cyl(root, mist, .045, .05, .02, 0, .265, 0, 24);
  return root;
}

// Wall-mounted storage heater: a round tank hung from the wall with its cold
// inlet and hot outlet stubs under the shell, which sets the -.43 lower bound.
function electricWaterHeater() {
  const root = group();
  turned(root, pearl, [[0, -.35], [.16, -.35], [.2, -.32], [.21, -.28], [.21, .28],
    [.2, .32], [.16, .35], [0, .35]], 48);
  face(root, mist, .19, .07, .012, 0, -.26, .205, .018, .003);
  cyl(root, inset, .013, .013, .08, -.09, -.39, 0, 14);
  cyl(root, mist, .013, .013, .08, .09, -.39, 0, 14);
  return root;
}

// The original electric heater stays cylindrical in saved layouts. Rotate
// the rounded section so the flat tank spans X, with its back at z = -.145.
function horizontalWaterHeater() {
  const root = group();
  face(root, pearl, .284, .37, .8, 0, 0, -.003, .08, .004).rotation.y = Math.PI / 2;
  face(root, inset, .26, .07, .012, 0, -.08, .139, .02, .003);
  cyl(root, inset, .013, .013, .08, 0, -.225, 0, 14);
  return root;
}

export const models = {
  'gas-water-heater': gasWaterHeater,
  'electric-water-heater': electricWaterHeater,
  'horizontal-water-heater': horizontalWaterHeater,
};
