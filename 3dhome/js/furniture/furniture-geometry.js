import { cachedModel } from '../renderer/geometry/model-parts.js';
import { furnitureModel } from '../domain/furniture/defaults.js';
import { whiteLiving } from './models/white-living.js';
import { whiteSeating } from './models/white-seating.js';
import { whiteTables } from './models/white-tables.js';
import { whiteKitchen } from './models/white-kitchen.js';
import { whiteCooking } from './models/white-cooking.js';
import { whiteBathroom } from './models/white-bathroom.js';
import { whiteLaundry } from './models/white-laundry.js';
import { whiteUtility } from './models/white-utility.js';
import { buildWhiteAc, buildWhiteCurtain, buildWhiteFan, buildWhiteRollerBlind, setRollerDrop } from './models/white-appliances.js';

const staticParts = {
  ...whiteLiving, ...whiteSeating, ...whiteTables, ...whiteKitchen, ...whiteBathroom,
  ...whiteCooking, ...whiteLaundry, ...whiteUtility, wallAc: buildWhiteAc,
};

const wovenBuilders = new Map();

// Woven sheets vary by corner rounding / ellipse; cache one shared geometry
// set per (model, rounding, oval) combination, like every other white model.
function wovenSheetModel(key, opts) {
  const rounding = opts?.rounding == null ? 'legacy' : Math.max(0, Math.min(1, Number(opts.rounding) || 0));
  const oval = !!opts?.oval;
  const cacheKey = `${key}:${rounding}:${oval}`;
  let builder = wovenBuilders.get(cacheKey);
  if (!builder) {
    builder = () => staticParts[key]({ rounding: rounding === 'legacy' ? null : rounding, oval });
    wovenBuilders.set(cacheKey, builder);
  }
  return cachedModel(builder, { unbatched: true });
}

export function buildFurnitureParts(type, opts) {
  const group = furnitureModel(type)?.key ?? 'box';
  // Moving panels and blades need their own pivots, not a static batch.
  if (group === 'curtain') return buildWhiteCurtain();
  if (group === 'rollerBlind') return buildWhiteRollerBlind();
  if (group === 'fan') return buildWhiteFan();
  if (group === 'rug' || group === 'tapestry') return wovenSheetModel(group, opts);
  return cachedModel(staticParts[group]);
}

/** Rebuild only the woven sheet geometry, keeping the placed object and its bindings. */
export function applyFurnitureShape(root, type, opts) {
  if (!root) return;
  const key = furnitureModel(type)?.key;
  if (key !== 'rug' && key !== 'tapestry') return;
  for (const child of [...root.children]) root.remove(child);
  const next = wovenSheetModel(key, opts);
  for (const child of [...next.children]) root.add(child);
  if (opts?.rounding != null) root.userData.rounding = Math.max(0, Math.min(1, Number(opts.rounding) || 0));
  else delete root.userData.rounding;
  root.userData.oval = !!opts?.oval;
}

/** Pure curtain pose, reusable by the static model builder and live animation. */
export function setCurtainGeometry(root, value) {
  if (!root) return;
  const open = Math.max(0, Math.min(1, Number(value) || 0));
  const fabric = root.getObjectByName('rollerFabric');
  if (fabric) {
    setRollerDrop(fabric, root.getObjectByName('rollerHem'), open);
    root.userData.openness = open;
    return;
  }
  const left = root.getObjectByName('curtainLeft'), right = root.getObjectByName('curtainRight');
  if (!left || !right) return;
  left.position.z = -open * .702; right.position.z = open * .702;
  const bunch = 1 - open * .78;
  left.scale.set(1, 1, bunch); right.scale.set(1, 1, bunch);
  root.userData.openness = open;
}
