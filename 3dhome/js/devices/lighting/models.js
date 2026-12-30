import { group, turned, cyl, rod, slab, white, pearl, mist, inset } from '../../renderer/geometry/white-parts.js';

// Ceiling fittings hang down from y=0. Their diffusers get independent
// materials when the shared template is instantiated.
function diffuser(part) {
  part.userData.deviceEmitter = true;
  part.userData.ownMaterial = true;
}

function ceiling() {
  const root = group();
  slab(root, mist, .39, .02, .39, 0, -.01, 0, .085, .006);
  slab(root, pearl, .51, .03, .51, 0, -.032, 0, .12);
  slab(root, mist, .49, .008, .49, 0, -.048, 0, .11, .003);
  diffuser(slab(root, white, .56, .04, .56, 0, -.07, 0, .135, .017));
  return root;
}

function downlight() {
  const root = group();
  cyl(root, mist, .052, .056, .021, 0, -.0105, 0);
  turned(root, white, [[.052,-.018], [.049,-.04], [.054,-.047], [.074,-.047],
    [.079,-.045], [.08,-.041], [.08,-.025], [.077,-.02], [.071,-.018], [.052,-.018]]);
  cyl(root, inset, .05, .053, .012, 0, -.04, 0);
  diffuser(cyl(root, white, .045, .041, .01, 0, -.05, 0));
  return root;
}

function pendant() {
  const root = group();
  cyl(root, pearl, .064, .061, .032, 0, -.016, 0);
  cyl(root, mist, .051, .05, .006, 0, -.035, 0);
  for (let i = 0; i < 3; i++) {
    const a = i * 2 * Math.PI / 3;
    const point = (r, y) => [r * Math.sin(a), y, r * Math.cos(a)];
    rod(root, mist, point(.038, -.036), point(.253, -.666), .0032, .0032);
  }
  turned(root, pearl, [[.233,-.678], [.273,-.678], [.273,-.663], [.268,-.658],
    [.238,-.658], [.233,-.663], [.233,-.678]], 48);
  diffuser(turned(root, white, [[.226,-.684], [.226,-.699], [.23,-.707], [.238,-.71],
    [.268,-.71], [.276,-.707], [.28,-.699], [.28,-.684], [.278,-.679],
    [.273,-.677], [.233,-.677], [.228,-.679], [.226,-.684]], 48));
  return root;
}

function strip() {
  const root = group();
  for (const x of [-.36, .36]) slab(root, mist, .086, .012, .044, x, -.006, 0, .018, .004);
  slab(root, pearl, .982, .022, .048, 0, -.022, 0, .022, .005);
  diffuser(slab(root, white, 1, .021, .06, 0, -.0425, 0, .029, .009));
  return root;
}

// Table lamp for desks and cabinets. Origin is the base plane so the same
// shell works on a floor, tabletop or cabinet at any custom installation
// height; the shade diffuser is the live light emitter.
function tableLamp() {
  const root = group();
  turned(root, mist, [[0, 0], [.08, 0], [.09, .008], [.09, .02], [.082, .026], [0, .026]], 40);
  cyl(root, pearl, .011, .014, .274, 0, .163, 0, 20);
  // Wide open shade mouth faces down toward the desk; the diffuser sits
  // just inside the mouth so the lamp lights the surface below.
  turned(root, pearl, [[.102, .3], [.11, .3], [.11, .312], [.058, .44], [.052, .45],
    [.042, .45], [.048, .435], [.098, .312], [.098, .3], [.102, .3]], 40);
  diffuser(turned(root, white, [[0, .302], [.098, .302], [.098, .312], [0, .312]], 40));
  return root;
}

export const models = {
  'ceiling-light': ceiling,
  'downlight': downlight,
  'pendant-light': pendant,
  'light-strip': strip,
  'table-lamp': tableLamp,
};
