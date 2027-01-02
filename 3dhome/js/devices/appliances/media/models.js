import { group, face, turned, box, slab, white, pearl, mist, inset } from '../../../renderer/geometry/white-parts.js';

// Desk smart speaker: a fabric-wrapped shell with the halo light ring seated
// in a recessed top dish. The colour-cycling animation lives in the effects
// layer so HA can start/stop it without touching this static geometry.
function smartSpeaker() {
  const root = group();
  turned(root, pearl, [[0, 0], [.07, 0], [.082, .012], [.085, .03], [.085, .26],
    [.08, .285], [.068, .3], [0, .3]], 48);
  turned(root, mist, [[.086, .06], [.089, .075], [.089, .21], [.086, .225]], 48);
  turned(root, inset, [[0, .3], [.055, .3], [.06, .304], [.06, .312], [.052, .316], [0, .316]], 48);
  box(root, white, .05, .004, .008, 0, .318, 0);
  return root;
}

// Monitor / TV: the stand foot rests on y=0 so installation height is the
// clearance below the screen; wall mounting still measures from the floor.
function monitorTv() {
  const root = group();
  face(root, pearl, .96, .56, .04, 0, .36, 0, .012, .008);
  face(root, inset, .9, .5, .006, 0, .37, .022, .006, .003);
  box(root, mist, .08, .1, .05, 0, .05, -.01);
  slab(root, pearl, .34, .02, .2, 0, .01, .02, .03);
  return root;
}

// Robot vacuum: a flat disc resting on the floor with an LDS turret bump.
function robotVacuum() {
  const root = group();
  turned(root, pearl, [[0, 0], [.16, 0], [.172, .012], [.175, .03], [.175, .07],
    [.168, .085], [.15, .09], [0, .09]], 48);
  turned(root, mist, [[.176, .02], [.178, .03], [.178, .06], [.176, .07]], 48);
  turned(root, inset, [[0, .09], [.045, .09], [.05, .095], [.05, .112], [.042, .115], [0, .115]], 32);
  box(root, white, .06, .004, .014, 0, .092, -.08);
  return root;
}

export const models = {
  'monitor-tv': monitorTv,
  'smart-speaker': smartSpeaker,
  'robot-vacuum': robotVacuum,
};
