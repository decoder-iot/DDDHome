import { group, face, box, cyl, slab, rod, white, pearl, mist, inset } from '../../renderer/geometry/white-parts.js';

const glass = inset.clone();
glass.setValues({ transparent: true, opacity: .42, depthWrite: false, roughness: .26 });
const sides = [-1, 1];

function steamOven() {
  const root = group();
  // A real opening behind the glazed door, with a fan, guides and wire rack.
  slab(root, pearl, .598, .051, .523, 0, .0255, -.0385, .015);
  slab(root, pearl, .6, .099, .532, 0, .3995, -.034, .016);
  for (let i = -5; i <= 5; i++) slab(root, mist, .01, .002, .074, i * .033, .449, -.2, .005, .001);
  face(root, mist, .502, .316, .077, 0, .2, -.26, .019);
  for (const s of sides) {
    slab(root, pearl, .052, .313, .521, s * .273, .2, -.039, .012);
    for (const y of [.1, .16, .22]) box(root, mist, .024, .009, .406, s * .237, y, -.008);
  }
  cyl(root, inset, .11, .11, .011, 0, .202, -.217, 36).rotation.x = Math.PI / 2;
  cyl(root, pearl, .028, .028, .02, 0, .202, -.205).rotation.x = Math.PI / 2;
  for (let i = 0; i < 8; i++) {
    const blade = group(root, 0, .202, -.207);
    blade.rotation.z = i * Math.PI / 4;
    face(blade, mist, .033, .07, .009, .017, .052, 0, .016).rotation.z = -.35;
  }
  slab(root, inset, .477, .018, .389, 0, .114, .003, .019);
  face(root, mist, .473, .019, .009, 0, .115, .197, .006);
  for (const z of [-.183, .192]) rod(root, pearl, [-.241, .17, z], [.241, .17, z], .006, .006);
  for (let i = -6; i <= 6; i++) rod(root, pearl, [i * .036, .177, -.184], [i * .036, .177, .193], .003, .003);

  // Door frame and a projecting bar handle. Overall depth includes the handle.
  face(root, white, .596, .053, .037, 0, .028, .23, .012);
  face(root, white, .596, .068, .037, 0, .313, .23, .012);
  for (const s of sides) {
    face(root, white, .056, .239, .036, s * .27, .167, .23, .01);
    box(root, mist, .026, .022, .044, s * .21, .314, .263, .006, 1);
  }
  face(root, glass, .5, .237, .008, 0, .167, .238, .014);
  slab(root, pearl, .492, .029, .034, 0, .314, .283, .016);
  face(root, mist, .586, .009, .016, 0, .352, .229, .004);
  face(root, white, .596, .089, .028, 0, .405, .232, .014);
  face(root, inset, .184, .053, .008, 0, .405, .247, .012);
  for (const s of sides) {
    const x = s * .207;
    cyl(root, mist, .033, .033, .023, x, .405, .255).rotation.x = Math.PI / 2;
    cyl(root, white, .028, .028, .01, x, .405, .266).rotation.x = Math.PI / 2;
    box(root, inset, .004, .014, .003, x, .421, .271);
  }
  return root;
}

function dishwasher() {
  const root = group();
  // Recessed plinth, uninterrupted drop-down door and a split fascia above it.
  slab(root, mist, .566, .089, .501, 0, .0445, -.038, .024);
  slab(root, pearl, .596, .721, .556, 0, .4395, -.022, .019);
  slab(root, white, .6, .022, .6, 0, .809, 0, .018);
  face(root, mist, .588, .71, .014, 0, .437, .259, .01);
  face(root, white, .594, .59, .038, 0, .381, .28, .015);
  face(root, pearl, .594, .112, .034, 0, .739, .272, .014);
  face(root, inset, .25, .061, .012, 0, .735, .288, .026);
  face(root, mist, .227, .035, .006, 0, .728, .294, .017);
  face(root, white, .262, .022, .014, 0, .76, .293, .011);
  face(root, inset, .116, .047, .009, .204, .741, .29, .009);
  for (const x of [-.25, -.211, -.172]) {
    cyl(root, mist, .014, .014, .009, x, .741, .29, 16).rotation.x = Math.PI / 2;
    cyl(root, white, .01, .01, .008, x, .741, .294, 16).rotation.x = Math.PI / 2;
  }
  // Pressed channels in the side skins remain visible in a three-quarter view.
  for (const s of sides) {
    const side = group(root, s * .297, .425, -.024);
    side.rotation.y = s * Math.PI / 2;
    for (const x of [-.156, 0, .156]) face(side, pearl, .113, .528, .006, x, 0, 0, .047);
  }
  return root;
}

export const whiteCooking = { steamOven, dishwasher };
