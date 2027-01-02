import { matchesDevicePreviewLayer, matchesPreviewLayer } from './device-organization.js';
import { containsPoint, deviceArea } from '../areas/areas.js';
import { deviceModel, isRelayLight } from './device-presentation.js';
import { allowsBatchControl } from './registry.js';
import { computeMetricView } from './metric-device.js';
import { forbiddenLaundryPowerIds, laundryPowerIds, laundrySpec } from '../bindings/laundry-bindings.js';

// Build from the entire current floor, before filtering by room, layer or
// collection. A heater can share its relay with a lamp outside that scope.
// Disabled laundry records protect every bound power entity on the floor, so
// a standalone switch tile cannot bypass the protection by sharing the entity.
export function batchControlFilter(floorDevices) {
  const protectedIds = new Set();
  for (const dev of floorDevices) {
    if (dev?.entityId && !allowsBatchControl(dev)) protectedIds.add(dev.entityId);
    for (const id of forbiddenLaundryPowerIds(dev)) protectedIds.add(id);
  }
  return dev => {
    if (laundrySpec(dev?.type)) {
      const powers = laundryPowerIds(dev);
      return powers.length > 0 && powers.every(id => !protectedIds.has(id));
    }
    return allowsBatchControl(dev) && !protectedIds.has(dev.entityId);
  };
}

/** HA entity IDs this record may operate on during batch control. */
export function batchControlEntityIds(dev) {
  const powers = laundryPowerIds(dev);
  return powers.length ? powers : dev?.entityId ? [dev.entityId] : [];
}

/** One logical control per bound entity within a floor. Local models stay independent. */
export function uniqueByEntity(records, scope = null) {
  const seen = new Set();
  return records.filter(record => {
    const entityId = record.kind === 'furniture' ? record.displayKey ?? record.entityId : record.entityId;
    if (!entityId) return true;
    const key = scope ? scope(record) + ':' + entityId : entityId;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Pure home-control logic (no DOM / WebGL).
 * Scene presets + tab label visibility — shared by UI and unit tests.
 */

/** @typedef {'reading'|'entertainment'|'away'|'sleep'|null} SceneId */

/**
 * Scene mode definitions (DDDHome labels).
 * match(dev) decides which lights stay on for focus scenes.
 */
export const SCENE_DEFS = {
  reading: {
    id: "reading",
    name: "阅读模式",
    match: (dev) =>
      dev.type === "light" &&
      /办公|书房|床头|阅读|色温|主卧灯/.test(`${dev.name || ""}${dev.room || ""}`),
    on: true,
    brightness: 72,
    kelvin: 3200,
    ambient: { amb: 0.82, key: 1.05 },
  },
  entertainment: {
    id: "entertainment",
    name: "娱乐模式",
    match: (dev) =>
      dev.type === "light" &&
      /客厅|影音|餐厅|电视|沙发/.test(`${dev.name || ""}${dev.room || ""}`),
    on: true,
    brightness: 100,
    kelvin: 4200,
    ambient: { amb: 0.98, key: 1.32 },
  },
  away: {
    id: "away",
    name: "离家模式",
    match: () => true,
    on: false,
    brightness: 0,
    kelvin: 4000,
    ambient: { amb: 0.62, key: 0.85 },
  },
  sleep: {
    id: "sleep",
    name: "睡眠模式",
    // Night / bedroom style only (name or room)
    match: (dev) =>
      dev.type === "light" && /床头|夜灯|主卧/.test(`${dev.name || ""}${dev.room || ""}`),
    on: true,
    brightness: 18,
    kelvin: 2700,
    ambient: { amb: 0.58, key: 0.75 },
  },
};

/**
 * Apply a scene preset to a device list in place.
 * Only mutates light devices' on/brightness/kelvin.
 * @param {Array<object>} devices
 * @param {SceneId} sceneId
 * @returns {{ sceneMode: SceneId, def: object|null }}
 */
export function applySceneToDevices(devices, sceneId) {
  const def = sceneId ? SCENE_DEFS[sceneId] : null;
  if (!def || !Array.isArray(devices)) {
    return { sceneMode: null, def: null };
  }

  const allowed = batchControlFilter(devices);
  const matches = new Map();
  for (const dev of devices) {
    if (dev.type !== "light" || !allowed(dev)) continue;
    if (dev.entityId && !matches.has(dev.entityId)) matches.set(dev.entityId, def.match(dev));
    const hit = dev.entityId ? matches.get(dev.entityId) : def.match(dev);
    if (def.id === "away") {
      dev.on = false;
      dev.brightness = 0;
    } else if (hit) {
      dev.on = !!def.on;
      dev.brightness = isRelayLight(dev) ? 100 : def.brightness;
      if (def.kelvin != null && !isRelayLight(dev)) dev.kelvin = def.kelvin;
    } else {
      dev.on = false;
      dev.brightness = 0;
    }
  }

  return { sceneMode: sceneId, def };
}

/** Split scene lights by whether they can be executed by Home Assistant. */
export function partitionSceneLightTargets(devices) {
  const list = Array.isArray(devices) ? devices : [];
  const allowed = batchControlFilter(list);
  const lights = list.filter(dev => dev?.type === "light" && allowed(dev));
  return {
    bound: uniqueByEntity(lights.filter((dev) => !!dev.entityId)),
    local: lights.filter((dev) => !dev.entityId),
  };
}

/** Execute all bound scene lights and retain the device associated with each result. */
export async function executeSceneWrites(devices, setLight) {
  const { bound, local } = partitionSceneLightTargets(devices);
  const settled = await Promise.allSettled(
    bound.map((dev) => Promise.resolve().then(() => setLight(dev)))
  );
  const succeeded = [];
  const failed = [];
  settled.forEach((result, index) => {
    const device = bound[index];
    if (result.status === "fulfilled") succeeded.push(device);
    else failed.push({ device, error: result.reason });
  });
  return { bound, local, succeeded, failed };
}

/**
 * Whether a device label should show under a bottom tab mode. Uses the same
 * runtime preview rule as the room deck and tab counts (collections stay whole).
 * @param {{ type?: string, layerId?: string, modelId?: string, collectionId?: string }} dev
 * @param {string} mode lighting | devices | security | env | edit | ...
 */
export function isDeviceVisibleForMode(dev, mode) {
  return !!dev && matchesDevicePreviewLayer(dev, mode);
}

/**
 * @param {Array<object>} devices
 * @returns {{ lightsOn: number, deviceCount: number }}
 */
export function computeQuickStats(devices) {
  const list = Array.isArray(devices) ? uniqueByEntity(devices) : [];
  // A shared relay can also have a switch model earlier in the floor list.
  const lights = Array.isArray(devices) ? uniqueByEntity(devices.filter(d => d.type === 'light')) : [];
  const lightsOn = lights.filter((d) => d.on && (d.brightness ?? 0) > 0).length;
  return { lightsOn, deviceCount: list.length };
}

/** Official UI labels required by the DDDHome shell. */
export const SCENE_LABELS = ["阅读模式", "娱乐模式", "离家模式", "睡眠模式"];
export const MODE_TAB_LABELS = ["照明", "设备", "环境", "安防", "场景"];

/** Explicit collections are organizational anchors, never aggregate controls. */
export function buildDeviceLabelItems(devices, collections, mode, expandedId = null, logical = false) {
  const visible = (devices || []).filter(device => mode === 'all' || isDeviceVisibleForMode(device, mode));
  const groups = new Map((collections || []).filter(group => mode === 'all' || matchesPreviewLayer(group.layerId, mode)).map(group => [group.id, group]));
  const members = new Map();
  for (const device of visible) {
    if (!groups.has(device.collectionId)) continue;
    if (!members.has(device.collectionId)) members.set(device.collectionId, []);
    members.get(device.collectionId).push(device);
  }
  const items = [];
  for (const [id, group] of groups) {
    const models = members.get(id) || [];
    if (models.length < 2) continue;
    const children = logical ? uniqueByEntity(models) : models;
    const lights = children.filter(device => device.type === 'light');
    const lightsOn = lights.filter(isLightOn).length;
    items.push({ ...group, kind: 'collection', expanded: id === expandedId, on: lightsOn > 0,
      value: id !== expandedId && lights.length ? `开 ${lightsOn} · 关 ${lights.length - lightsOn}` : `${children.length} 个设备`,
      count: children.length, deviceIds: children.map(device => device.id) });
  }
  const activeGroups = new Set(items.map(item => item.id));
  const focusedGroupId = activeGroups.has(expandedId) ? expandedId : null;
  const seen = new Set();
  if (logical && !focusedGroupId) {
    for (const device of visible) if (activeGroups.has(device.collectionId) && device.entityId) seen.add(device.entityId);
  }
  // Keep the expanded anchor as the way back, in both preview and edit mode.
  if (focusedGroupId) items.splice(0, items.length, ...items.filter(item => item.id === focusedGroupId));
  for (const device of visible) {
    if (focusedGroupId && device.collectionId !== focusedGroupId) continue;
    if (activeGroups.has(device.collectionId) && device.collectionId !== expandedId) continue;
    if (logical && device.entityId) {
      if (seen.has(device.entityId)) continue;
      seen.add(device.entityId);
    }
    items.push({ ...device, kind: 'device', deviceId: device.id,
      expandedMember: activeGroups.has(device.collectionId) && device.collectionId === expandedId });
  }
  return items;
}

export function regionKey(dev) {
  const r = String(dev?.room || "").trim();
  return r || "未分区";
}

export function isLightOn(dev) {
  return !!(dev && dev.type === "light" && dev.on && (dev.brightness ?? 0) > 0);
}

/** Group light devices by room / 分区. */
export function groupLightsByRegion(devices) {
  const map = new Map();
  for (const d of devices || []) {
    if (!d || d.type !== "light") continue;
    const k = regionKey(d);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(d);
  }
  return map;
}

function centroid(devs) {
  const n = devs.length || 1;
  let x = 0;
  let z = 0;
  let y = 0;
  for (const d of devs) {
    x += Number(d.x) || 0;
    z += Number(d.z) || 0;
    y += Number(d.y) || 1.2;
  }
  return { x: x / n, z: z / n, y: y / n };
}

/**
 * Lighting-tab labels: one cluster per region; click expands into sub-labels.
 * @param {Array<object>} devices
 * @param {string[]|Set<string>} expandedRegions
 */
export function buildLightingLabelItems(devices, expandedRegions = []) {
  const expanded = expandedRegions instanceof Set ? expandedRegions : new Set(expandedRegions || []);
  const items = [];
  for (const [region, lights] of groupLightsByRegion(devices)) {
    if (expanded.size && !expanded.has(region)) continue;
    const c = centroid(lights);
    const onCount = lights.filter(isLightOn).length;
    const single = lights.length === 1;
    const open = expanded.has(region);
    if (single || open) {
      if (!single) {
        items.push({
          kind: "cluster",
          id: `cluster:${region}`,
          region,
          x: c.x,
          z: c.z,
          y: c.y,
          name: region,
          value: "收起",
          on: onCount > 0,
          expanded: true,
          count: lights.length,
          onCount,
          deviceIds: lights.map((d) => d.id),
        });
      }
      for (const d of lights) {
        items.push({
          kind: "light",
          id: d.id,
          region,
          deviceId: d.id,
          x: d.x,
          z: d.z,
          y: d.y || 1.2,
          name: d.name || "灯光",
          value: isLightOn(d) ? (isRelayLight(d) ? '开' : `${Math.round(d.brightness)}%`) : '关',
          on: isLightOn(d),
        });
      }
    } else {
      items.push({
        kind: "cluster",
        id: `cluster:${region}`,
        region,
        x: c.x,
        z: c.z,
        y: c.y,
        name: region,
        value: onCount ? `${onCount}/${lights.length} 开` : `${lights.length}盏 · 关`,
        on: onCount > 0,
        expanded: false,
        count: lights.length,
        onCount,
        deviceIds: lights.map((d) => d.id),
      });
    }
  }
  return items;
}

export function toggleLightRegion(expanded, region) {
  const next = new Set(expanded || []);
  return next.has(region) ? [] : [region];
}

/** HA cover → 0 closed … 1 fully open. */
export function coverOpennessFromHa(haState) {
  if (!haState) return 0;
  const pos = haState.attributes?.current_position;
  if (pos != null && Number.isFinite(Number(pos))) {
    return Math.max(0, Math.min(1, Number(pos) / 100));
  }
  const s = String(haState.state || "");
  if (s === "open") return 1;
  if (s === "closed") return 0;
  if (s === "opening" || s === "closing") return 0.5;
  return 0;
}

export function fanRunningFromHa(haState) {
  return String(haState?.state || "") === "on";
}

export function fanSpeedRatioFromHa(haState) {
  const p = haState?.attributes?.percentage;
  if (p != null && Number.isFinite(Number(p))) return Math.max(0, Math.min(1, Number(p) / 100));
  return fanRunningFromHa(haState) ? 0.6 : 0;
}

export function isOccupancySensor(dev) {
  if (!dev || dev.type !== "binary_sensor") return false;
  const blob = `${dev.name || ""} ${dev.room || ""} ${dev.entityId || ""} ${dev.deviceClass || ""}`;
  return /人体|人感|motion|occupancy|presence/i.test(blob);
}

export function pointInZone(x, z, points) {
  return containsPoint(points, { x, z });
}

function binaryStatus(value) {
  return value === 'on' ? 'occupied' : value === 'off' ? 'idle' : 'unknown';
}

const alarmClasses = new Set(['gas', 'moisture', 'smoke']);
function automaticSignal(device, getState) {
  const group = deviceModel(device.modelId)?.groupId;
  if (group === 'gas-safety-sensor' && device.metricBindings) {
    // Floor snapshots omit metricView. Read the same roles as the card, not
    // the primary entity alone (often a numeric concentration, not a switch).
    const view = getState ? computeMetricView(device, getState) : device.metricView;
    if (!view?.boundCount) return null;
    if (view.grade.id === 'alarm') return 'occupied';
    const { concentration, status } = view.readings;
    if (concentration.status === 'unbound' && status.entity?.attributes?.device_class === 'gas'
        && status.entityId?.startsWith('binary_sensor.')) return binaryStatus(status.entity.state);
    return view.grade.id === 'normal' ? 'idle' : 'unknown';
  }
  if (device.type !== 'binary_sensor' && !device.entityId?.startsWith('binary_sensor.')) return null;
  const remote = device.entityId && getState?.(device.entityId);
  const kind = remote?.attributes?.device_class || device.deviceClass;
  const alarm = alarmClasses.has(kind) || group === 'smoke-sensor' || group === 'water-leak-sensor';
  if (!alarm && !isOccupancySensor(device) && !['motion', 'occupancy', 'presence'].includes(kind)) return null;
  // An unbound copy can still carry the last reading of its source.
  if (alarm && !device.entityId && !device.demoReading) return null;
  if (getState && device.entityId) return binaryStatus(remote?.state);
  if (device.haUnavailable) return 'unknown';
  return device.on || device.stateText === 'on' ? 'occupied' : 'idle';
}

/** Resolve each device once per floor. Alarm > unknown > idle; explicit
 * zone sources are exclusive even if offline. Never persist inferred links. */
export function zoneStatuses(zones, devices, getState) {
  const result = new Map();
  for (const zone of zones) {
    result.set(zone, zone.entityId ? binaryStatus(getState?.(zone.entityId)?.state) : 'idle');
  }
  for (const device of devices || []) {
    const signal = automaticSignal(device, getState);
    if (!signal || signal === 'idle') continue;
    const zone = deviceArea(device, zones);
    if (zone && !zone.entityId && result.get(zone) !== 'occupied') result.set(zone, signal);
  }
  return result;
}

export function zoneStatus(zone, devices, entityState, zones = [zone]) {
  if (zone.entityId) return binaryStatus(entityState?.state);
  return zoneStatuses(zones, devices).get(zone) || 'idle';
}

/** Keep the boolean API consistent with the renderer's area ownership. */
export function zoneOccupied(zone, devices, entityState, zones = [zone]) {
  if (!zone) return false;
  const list = Array.isArray(devices) ? devices : [];
  if (zone.entityId) {
    if (entityState) return entityState.state === 'on';
    const d = list.find((x) => x.entityId === zone.entityId);
    if (d) return !!(d.on || d.stateText === "on");
    return false;
  }
  return zoneStatus(zone, list, entityState, zones) === 'occupied';
}
