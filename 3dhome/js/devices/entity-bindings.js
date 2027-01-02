import { entities } from '../renderer/scene/scene.js';
import { deviceState } from '../core/state/device-records.js';
import { editorState } from '../core/state/editor-state.js';
import { canEditKind } from '../editor/canvas-layers.js';
import { refreshDeviceViews } from '../core/state/device-state.js';
import { pushUndo } from '../core/history/undo.js';
import { FURNITURE_DEVICE_DOMAINS } from '../domain/furniture/defaults.js';
import { metricBindingsOf, metricSpecFor, primaryEntityId } from '../domain/devices/metric-device.js';
import { kitchenBindingsOf, kitchenPowerId, kitchenSpec } from '../domain/bindings/kitchen-bindings.js';
import { laundryBindingsOf, laundrySpec, validateLaundryBindings } from '../domain/bindings/laundry-bindings.js';

const roleSpec = (kind, data) => kind === 'furniture'
  ? (kitchenSpec(data.type) || laundrySpec(data.type)) : metricSpecFor(data);
const rolesOf = (kind, data) => kind === 'furniture'
  ? (kitchenSpec(data.type) ? kitchenBindingsOf(data) : laundryBindingsOf(data)) : metricBindingsOf(data);

// Scope ownership to the live floor. Do not build area/label data for each HA option.
export function bindingOwners(exclude) {
  const index = new Map();
  function add(kind, data) {
    if (kind === exclude.kind && data.id === exclude.id) return;
    const ids = new Set([data.entityId]);
    if (data.metricBindings) {
      for (const entityId of Object.values(rolesOf(kind, data))) ids.add(entityId);
    }
    for (const entityId of ids) {
      if (!entityId) continue;
      if (!index.has(entityId)) index.set(entityId, []);
      index.get(entityId).push({ kind, id: data.id, name: data.name, editable: canEditKind(kind) });
    }
  }
  for (const dev of deviceState.devices) add('device', dev);
  for (const { userData } of entities.values()) {
    if (userData.kind === 'furniture' && FURNITURE_DEVICE_DOMAINS[userData.type]) add('furniture', userData);
  }
  return index;
}

function targetData({ kind, id }) {
  return kind === 'device' ? deviceState.devices.find(dev => dev.id === id) : entities.get(id)?.userData;
}

function snapshot({ kind, id }, data) {
  const entry = { kind, id, entityId: data.entityId || null };
  // A sensor's domain and a HA-derived name can change when attaching.
  if (kind === 'device') Object.assign(entry, { type: data.type, name: data.name });
  if (roleSpec(kind, data)) entry.metricBindings = data.metricBindings && { ...data.metricBindings };
  if (kind === 'furniture' && laundrySpec(data.type)) entry.batchControl = data.batchControl;
  return entry;
}

// Transfer is a single history item, even across device and furniture layers.
// Never restore a whole floor or an old HA reading to undo a binding.
function applyBindings(entries) {
  const targets = entries.map(targetData);
  if (targets.some(data => !data)) return null;
  const inverse = entries.map((entry, i) => snapshot(entry, targets[i]));
  entries.forEach(({ kind, id, ...fields }, i) => Object.assign(targets[i], fields));
  document.dispatchEvent(new CustomEvent('entitybindingschange', { detail: entries }));
  refreshDeviceViews({ rebuildLabels: true, save: true });
  return { type: 'entityBindings', value: inverse };
}

function roleChange(target, data, metricBindings) {
  const next = { ...data, metricBindings };
  const entityId = target.kind === 'furniture' ? kitchenPowerId(next) : primaryEntityId(next);
  return { ...target, metricBindings, entityId };
}

// Moving one role must not clear other readings, or leave a second route to
// the transferred switch that would silently restore it on the next edit.
function detach(target, entityId) {
  const data = targetData(target);
  if (data.metricBindings && roleSpec(target.kind, data)) {
    const bindings = rolesOf(target.kind, data);
    for (const [role, id] of Object.entries(bindings)) if (id === entityId) delete bindings[role];
    return roleChange(target, { ...data, entityId: data.entityId === entityId ? null : data.entityId }, bindings);
  }
  return { ...target, entityId: null };
}

export function changeBinding(target, entityId, choice, role = null) {
  const data = targetData(target);
  if (!editorState.editMode || !canEditKind(target.kind) || !data) return false;
  const spec = roleSpec(target.kind, data);
  let change = { ...target, entityId };
  if (role) {
    const field = spec?.roles.find(item => item.key === role);
    if (!field || (entityId && !(field.domains || ['sensor']).includes(entityId.split('.')[0]))) return false;
    const bindings = rolesOf(target.kind, data);
    if (entityId) bindings[role] = entityId;
    else delete bindings[role];
    if (entityId && target.kind === 'furniture' && kitchenSpec(data.type) &&
        kitchenBindingsOf({ type: data.type, metricBindings: bindings })[role] !== entityId) return false;
    if (target.kind === 'furniture' && laundrySpec(data.type)) {
      try { validateLaundryBindings({ type: data.type, metricBindings: bindings }); }
      catch { return false; }
    }
    change = roleChange(target, data, bindings);
  } else if (spec && !spec.auxiliary) return false;
  const owners = entityId ? bindingOwners(target).get(entityId) || [] : [];
  if (owners.length && !['share', 'transfer'].includes(choice?.mode)) return false;
  const changes = [change];
  if (choice?.mode === 'transfer') {
    // A confirmation must not silently detach new or locked owners.
    if (owners.length !== choice.owners?.length || owners.some(({ kind, id, editable }, i) =>
      !editable || choice.owners[i].kind !== kind || choice.owners[i].id !== id)) return false;
    for (const { kind, id } of owners) changes.push(detach({ kind, id }, entityId));
  }
  const undo = applyBindings(changes);
  if (undo) pushUndo(undo);
  return !!undo;
}

export function setLaundryBatchControl(id, enabled) {
  const target = { kind: 'furniture', id };
  const data = targetData(target);
  if (!editorState.editMode || !canEditKind('furniture') || !data || !laundrySpec(data.type)) return false;
  if (typeof enabled !== 'boolean' || data.batchControl === enabled) return false;
  const undo = applyBindings([{ ...target, batchControl: enabled }]);
  if (undo) pushUndo(undo);
  return !!undo;
}

export function applyBindingHistory(action) {
  return applyBindings(action.value);
}
