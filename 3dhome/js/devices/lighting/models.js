import * as THREE from 'three';
import { group, mesh, turned, cyl, rod, slab, white, pearl, mist, inset } from '../../renderer/geometry/white-parts.js';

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

// One continuous rectangular ribbon, like a picture frame: the outer edge is
// w × d metres and the 6 cm glow band sits inside it. Corners can be rounded
// (radius up to half the shorter side, where a square frame becomes a circle
// and a rectangle a stadium loop) and one side can be omitted for a
// three-side wall-hugging run. Coordinates below are local X (width) and Y
// (plan depth, mapped to world Z by the X rotation), in metres.
const LOOP_BODY = { band: .048, height: .033, top: 0 };
const LOOP_GLOW = { band: .06, height: .021, top: -.032 };
const LOOP_CORNER_STEPS = 10;

function arcPoints(cx, cy, r, from, to, steps = LOOP_CORNER_STEPS) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = from + (to - from) * i / steps;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

// Closed rounded rectangle outline; counter-clockwise unless `ccw` is false.
function roundedRectPoints(hw, hd, radius, ccw = true) {
  const r = Math.max(0, Math.min(radius, hw, hd));
  const seq = [
    ...arcPoints(hw - r, -hd + r, r, -Math.PI / 2, 0),
    ...arcPoints(hw - r, hd - r, r, 0, Math.PI / 2),
    ...arcPoints(-hw + r, hd - r, r, Math.PI / 2, Math.PI),
    ...arcPoints(-hw + r, -hd + r, r, Math.PI, 1.5 * Math.PI),
  ];
  const pts = [];
  for (const [x, y] of seq) {
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(last[0] - x, last[1] - y) > 1e-6) pts.push([x, y]);
  }
  return ccw ? pts : pts.reverse();
}

// Open three-side run with the gap on the front (-Y) side: from (+hw, -hd)
// along the right side, around the back corners, to (-hw, -hd).
function openThreeSidePoints(hw, hd, r) {
  const pts = [];
  const add = (x, y) => {
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(last[0] - x, last[1] - y) > 1e-6) pts.push([x, y]);
  };
  add(hw, -hd);
  add(hw, hd - r);
  for (const [x, y] of arcPoints(hw - r, hd - r, r, 0, Math.PI / 2)) add(x, y);
  for (const [x, y] of arcPoints(-hw + r, hd - r, r, Math.PI / 2, Math.PI)) add(x, y);
  add(-hw, -hd);
  return pts;
}

// Band polygon with one omitted side (front/right/back/left). Built for a
// front gap, swapping half extents and rotating for the other sides so the
// final frame keeps its w × d orientation.
function openBandPoints(hw, hd, radius, band, open) {
  const swap = open === 'right' || open === 'left';
  const ax = swap ? hd : hw, ay = swap ? hw : hd;
  const r = Math.max(0, Math.min(radius, ax, ay));
  const axIn = Math.max(.0005, ax - band), ayIn = Math.max(.0005, ay - band);
  const rIn = Math.max(0, Math.min(r - band, axIn, ayIn));
  const outer = openThreeSidePoints(ax, ay, r);
  const inner = openThreeSidePoints(axIn, ayIn, rIn).reverse();
  const pts = [...outer, ...inner];
  const theta = { front: 0, right: Math.PI / 2, back: Math.PI, left: -Math.PI / 2 }[open] || 0;
  if (!theta) return pts;
  const c = Math.cos(theta), s = Math.sin(theta);
  return pts.map(([x, y]) => [x * c - y * s, x * s + y * c]);
}

function loopBandGeometry(w, d, band, height, top, radius, open) {
  const hw = Math.max(.01, w / 2), hd = Math.max(.01, d / 2);
  const shape = new THREE.Shape();
  const line = (path, pts) => pts.forEach(([x, y], i) => i ? path.lineTo(x, y) : path.moveTo(x, y));
  if (open && open !== 'none') {
    line(shape, openBandPoints(hw, hd, radius, band, open));
    shape.closePath();
  } else {
    line(shape, roundedRectPoints(hw, hd, radius, true));
    shape.closePath();
    const hwIn = Math.max(.0005, hw - band), hdIn = Math.max(.0005, hd - band);
    const hole = new THREE.Path();
    line(hole, roundedRectPoints(hwIn, hdIn, Math.max(0, Math.min(radius - band, hwIn, hdIn)), false));
    hole.closePath();
    shape.holes.push(hole);
  }
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, steps: 1 });
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, top, 0);
  return geometry;
}

function loopStrip() {
  const root = group();
  const body = mesh(root, loopBandGeometry(1, 1, LOOP_BODY.band, LOOP_BODY.height, LOOP_BODY.top, 0, 'none'), pearl);
  body.userData.loopPart = 'body';
  const glow = mesh(root, loopBandGeometry(1, 1, LOOP_GLOW.band, LOOP_GLOW.height, LOOP_GLOW.top, 0, 'none'), white);
  glow.userData.loopPart = 'glow';
  diffuser(glow);
  return root;
}

// Root scale carries the outer frame size (device.scale.x / z in metres).
// Geometry is built at world size and mapped back into the unit frame so the
// 6 cm band stays constant on every side, corners stay true arcs and the
// optional radius / omitted side follow the same path as the line-light shader.
export function updateLoopStrip(root) {
  if (root?.userData?.modelId !== 'loop-light-strip-white') return;
  const sx = Math.max(.1, root.scale.x || 1);
  const sy = Math.max(.001, root.scale.y || 1);
  const sz = Math.max(.1, root.scale.z || 1);
  const rounding = root.userData.loopRounding;
  const radius = Math.max(0, Math.min(rounding?.radius ?? 0, Math.min(sx, sz) / 2));
  const open = rounding?.open ?? 'none';
  const key = `${sx.toFixed(4)}:${sy.toFixed(4)}:${sz.toFixed(4)}:${radius.toFixed(4)}:${open}`;
  if (root.userData.loopKey === key) return;
  root.userData.loopKey = key;
  for (const part of root.children) {
    const spec = part.userData.loopPart === 'glow' ? LOOP_GLOW : part.userData.loopPart === 'body' ? LOOP_BODY : null;
    if (!spec) continue;
    const geometry = loopBandGeometry(sx, sz, spec.band, spec.height, spec.top, radius, open);
    geometry.scale(1 / sx, 1 / sy, 1 / sz);
    if (!part.geometry.userData.shared) part.geometry.dispose();
    part.geometry = geometry;
  }
  root.updateMatrixWorld(true);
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
  'loop-light-strip': loopStrip,
  'table-lamp': tableLamp,
};
