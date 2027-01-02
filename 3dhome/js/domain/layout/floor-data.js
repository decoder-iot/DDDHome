/**
 * Pure floor-store helpers (no Three.js).
 * Commit a live snapshot into the store without touching other floors.
 */
import { zoneEnvironmentFields } from '../bindings/zone-bindings.js';
import { kitchenBindingsOf, kitchenPowerId, kitchenSpec } from '../bindings/kitchen-bindings.js';
import { laundryBindingsOf, laundrySpec } from '../bindings/laundry-bindings.js';
import { WALL_T } from '../../core/constants.js';

// The classic binding for a kitchen appliance is derived, never a second
// route to a switch. Do not retain empty maps after unbinding the last role.
export function furnitureBindingFields(data, type = data.type) {
  if (laundrySpec(type)) {
    const bindings = laundryBindingsOf({ type, metricBindings: data.metricBindings });
    return {
      entityId: data.entityId || null,
      ...(Object.keys(bindings).length ? { metricBindings: bindings } : {}),
      ...(typeof data.batchControl === 'boolean' ? { batchControl: data.batchControl } : {}),
    };
  }
  if (!kitchenSpec(type)) return { entityId: data.entityId || null };
  const source = { type, metricBindings: data.metricBindings };
  const metricBindings = kitchenBindingsOf(source);
  return { entityId: kitchenPowerId(source), ...(Object.keys(metricBindings).length ? { metricBindings } : {}) };
}

function cloneFurnitureSnapshot({ metricView: _metrics, kitchenView: _readings, laundryView: _laundry, ...item }) {
  if (kitchenSpec(item.type)) {
    const fields = furnitureBindingFields(item);
    delete item.metricBindings;
    Object.assign(item, fields);
  } else if (laundrySpec(item.type)) {
    const fields = furnitureBindingFields(item);
    delete item.metricBindings;
    delete item.batchControl;
    Object.assign(item, fields);
  }
  if (item.scale && typeof item.scale === 'object') item.scale = { ...item.scale };
  if (item.label) item.label = { ...item.label };
  return item;
}

export function cloneZoneSnapshot({ points, environment, ...zone }) {
  return {
    ...zone,
    ...zoneEnvironmentFields(environment),
    points: Array.isArray(points) ? points.map(p => ({ ...p })) : [],
  };
}

export function cloneFloorSnapshot(f = {}) {
  return {
    id: f.id,
    name: f.name,
    ...(Number.isFinite(f.displayOrder) ? { displayOrder: f.displayOrder } : {}),
    ...(Number.isFinite(f.floorHeight) ? { floorHeight: f.floorHeight } : {}),
    sceneTags: (f.sceneTags || []).map(tag => ({ ...tag })),
    walls: (f.walls || []).map((w) => ({ ...w, thickness: WALL_T })),
    furniture: (f.furniture || []).map(cloneFurnitureSnapshot),
    doors: (f.doors || []).map((d) => ({ ...d })),
    windows: (f.windows || []).map((w) => ({ ...w })),
    devices: (f.devices || []).map(({ metricView: _runtime, ...d }) => ({ ...d, ...(d.scale ? { scale: { ...d.scale } } : {}), ...(d.label ? { label: { ...d.label } } : {}) })),
    deviceCollections: (f.deviceCollections || []).map((c) => ({ ...c })),
    zones: (f.zones || []).map(cloneZoneSnapshot),
    floorBounds: f.floorBounds ? { ...f.floorBounds } : null,
  };
}

export function snapshotHasContent(s) {
  return !!(
    s &&
    ((s.walls && s.walls.length) ||
      (s.furniture && s.furniture.length) ||
      (s.doors && s.doors.length) ||
      (s.windows && s.windows.length) ||
      (s.devices && s.devices.length) ||
      (s.zones && s.zones.length))
  );
}

/** Skip commits that would wipe a floor while the live scene is not the source of truth. */
export function shouldCommitSnapshot(prev, snap, flags = {}) {
  if (flags.showAll || flags.tweening || flags.authoritative === false) return false;
  if (snapshotHasContent(prev) && !snapshotHasContent(snap) && !flags.editMode) return false;
  return true;
}

/** Write snapshot into `activeId` only; other floors stay intact. */
export function commitFloorIntoStore(store, activeId, snapshot) {
  if (!Array.isArray(store) || !activeId) return store || [];
  const idx = store.findIndex((f) => f.id === activeId);
  if (idx < 0) return store;
  const next = store.slice();
  next[idx] = cloneFloorSnapshot({
    ...snapshot,
    id: store[idx].id,
    name: store[idx].name,
    displayOrder: store[idx].displayOrder,
  });
  return next;
}

export function floorsInDisplayOrder(floors) {
  return [...floors].reverse().sort((a, b) => (a.displayOrder ?? Infinity) - (b.displayOrder ?? Infinity));
}
