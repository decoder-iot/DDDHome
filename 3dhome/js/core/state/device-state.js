/** Central device mutations and their visual/persistence side effects. */
import { deviceStore, deviceState } from './device-records.js';
import { selectionState } from './selection-state.js';
import { DEVICE_TYPE_NAMES } from "../../domain/devices/device-presentation.js";

let effects;
export function registerDeviceEffects(callbacks) { effects = callbacks; }

// Apply in this order: consumers of deviceviewschange need the new labels
// and zone geometry before the next autosave is scheduled.
export function refreshDeviceViews({ rebuildLabels = false, save = false } = {}) {
  if (rebuildLabels) effects.rebuild();
  else effects.update();
  effects.zones();
  effects.notify();
  if (save) effects.save();
}

export function updateDevice(deviceOrId, patch, { save = true, rebuildLabels = false } = {}) {
  const dev = typeof deviceOrId === "string"
    ? deviceStore.get(deviceOrId)
    : deviceOrId;
  if (!dev) return null;
  if (typeof patch === "function") patch(dev);
  else if (patch && typeof patch === "object") Object.assign(dev, patch);
  refreshDeviceViews({ rebuildLabels, save });
  return dev;
}

export function removeDevice(id, { save = true } = {}) {
  const removed = deviceStore.remove(id);
  if (!removed) return null;
  if (selectionState.selectedDeviceId === id) selectionState.selectedDeviceId = null;
  refreshDeviceViews({ rebuildLabels: true, save });
  return removed;
}

export function nextDeviceName(type = "light") {
  const base = DEVICE_TYPE_NAMES[type] || "设备";
  const used = new Set(deviceState.devices.map((dev) => String(dev.name || "").trim()));
  let index = 1;
  while (used.has(`${base} ${index}`)) index += 1;
  return `${base} ${index}`;
}
