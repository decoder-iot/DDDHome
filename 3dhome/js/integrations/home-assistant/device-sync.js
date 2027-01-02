import { metricSpecFor, metricTouchesEntity, primaryEntityId, refreshMetricDevices } from '../../domain/devices/metric-device.js';

/** Map HA state → device cache fields */
export function applyHaStateToDevice(dev, state) {
  if (!dev || !state) return dev;
  const domain = state.entity_id.split(".")[0];
  if (['sensor', 'binary_sensor'].includes(dev.type) && ['sensor', 'binary_sensor'].includes(domain)) dev.type = domain;
  if (state.state === "unavailable" || (state.state === "unknown" && domain !== "scene")) {
    dev.haUnavailable = true;
    return dev;
  }
  dev.haUnavailable = false;
  if (dev.stateText === "unavailable") dev.stateText = "";
  const attrs = state.attributes || {};

  if (domain === "light") {
    dev.on = state.state === "on";
    if (attrs.brightness != null) {
      dev.brightness = Math.max(dev.on ? 1 : 0, Math.round((attrs.brightness / 255) * 100));
    } else if (!dev.on) {
      dev.brightness = 0;
    } else if (!dev.brightness) {
      dev.brightness = 100;
    }
    if (attrs.color_temp_kelvin != null) {
      dev.kelvin = Math.round(attrs.color_temp_kelvin);
    } else if (attrs.color_temp != null && attrs.color_temp > 0) {
      dev.kelvin = Math.round(1e6 / attrs.color_temp);
    }
    if (attrs.friendly_name && !dev.nameLocked) {
      dev.name = attrs.friendly_name;
    }
  } else if (domain === 'water_heater') {
    // HA uses the current operation mode as the primary state.
    dev.stateText = state.state;
    dev.on = state.state !== 'off';
    dev.temperature = Number.isFinite(attrs.temperature) ? attrs.temperature : null;
    if (attrs.friendly_name && !dev.nameLocked) dev.name = attrs.friendly_name;
  } else if (domain === "switch" || domain === "input_boolean") {
    dev.on = state.state === "on";
    if (dev.type === 'light' && domain === 'switch') dev.brightness = dev.on ? 100 : 0;
    if (attrs.friendly_name && !dev.nameLocked) dev.name = attrs.friendly_name;
  } else if (domain === "binary_sensor") {
    dev.on = state.state === "on";
    dev.stateText = state.state;
    if (attrs.device_class) dev.deviceClass = attrs.device_class;
    if (attrs.friendly_name && !dev.nameLocked) dev.name = attrs.friendly_name;
  } else if (domain === "cover") {
    dev.on = state.state !== "closed";
    if (attrs.current_position != null) dev.brightness = Math.round(Number(attrs.current_position));
    if (attrs.friendly_name && !dev.nameLocked) dev.name = attrs.friendly_name;
  } else if (domain === "fan") {
    dev.on = state.state === "on";
    if (attrs.percentage != null) dev.brightness = Math.round(Number(attrs.percentage));
    if (attrs.friendly_name && !dev.nameLocked) dev.name = attrs.friendly_name;
  } else if (domain === "media_player") {
    // Media players keep their playback state; volume rides the brightness
    // rail and mute is kept beside it so generic controls work.
    dev.on = ['on', 'playing', 'paused'].includes(state.state);
    dev.stateText = state.state;
    if (attrs.volume_level != null) dev.brightness = Math.round(Math.min(100, Math.max(0, Number(attrs.volume_level) * 100)));
    else if (state.state === 'off') dev.brightness = 0;
    dev.muted = attrs.is_volume_muted === true || state.state === 'off';
    if (attrs.friendly_name && !dev.nameLocked) dev.name = attrs.friendly_name;
  } else if (domain === "vacuum") {
    // Vacuum states are lifecycle names; cleaning mirrors onto on/brightness.
    const running = ['cleaning', 'returning'].includes(state.state);
    dev.on = running;
    dev.stateText = state.state;
    if (attrs.fan_speed != null) dev.brightness = Math.round(Number(attrs.fan_speed));
    else if (state.state === 'docked') dev.brightness = 0;
    if (Number.isFinite(attrs.battery_level)) dev.unit = '%';
    if (attrs.friendly_name && !dev.nameLocked) dev.name = attrs.friendly_name;
  } else if (domain === "sensor") {
    dev.stateText = state.state;
    dev.unit = attrs.unit_of_measurement || "";
    dev.on = true;
    if (attrs.friendly_name && !dev.nameLocked) dev.name = attrs.friendly_name;
  } else if (domain === 'climate') {
    dev.on = state.state !== 'off'; dev.hvacMode = state.state;
    dev.temperature = Number.isFinite(attrs.temperature) ? attrs.temperature : null;
    dev.stateText = state.state; dev.unit = attrs.temperature_unit || '°C';
    if (attrs.friendly_name && !dev.nameLocked) dev.name = attrs.friendly_name;
  } else if (domain === 'scene' || domain === 'script') {
    dev.stateText = state.state; dev.on = domain === 'script' && state.state === 'on';
  } else if (domain === 'camera') {
    // Cameras stream on their own; entity_picture snapshots are read from the
    // live attributes at render time and never persisted.
    dev.stateText = state.state;
    dev.on = state.state !== 'off';
  }
  return dev;
}

/** Reconcile a loaded floor with the latest cache without issuing HA writes. */
export function syncDevicesFromHa(devices, ha) {
  for (const dev of devices || []) {
    // Repair stale single bindings on import before reading the cache. Only
    // the configured power role owns a purifier's ordinary switch.
    if (metricSpecFor(dev)?.binding) dev.entityId = primaryEntityId(dev);
    if (!dev.entityId) continue;
    const remote = ha.getState(dev.entityId);
    if (remote) applyHaStateToDevice(dev, remote);
    else if (ha.ready) dev.haUnavailable = true;
  }
  // Multi-metric devices also read their secondary bound entities.
  refreshMetricDevices(devices, id => ha.getState(id));
  return devices;
}

const haDeviceStateVersions = new WeakMap();

export function getHaDeviceStateVersion(dev) {
  return haDeviceStateVersions.get(dev) || 0;
}

/** Apply one HA event to every local device bound to the entity. */
export function applyHaEventToDevices(devices, entityId, haState, getState = null) {
  const bound = (Array.isArray(devices) ? devices : []).filter(
    (dev) => dev?.entityId === entityId || metricTouchesEntity(dev, entityId));
  for (const dev of bound) {
    // Secondary role entities (e.g. filter life) must never overwrite the
    // primary fan/switch state, friendly name or in-flight write version.
    if (dev.entityId !== entityId) continue;
    if (haState) applyHaStateToDevice(dev, haState);
    else dev.haUnavailable = true;
    haDeviceStateVersions.set(dev, getHaDeviceStateVersion(dev) + 1);
  }
  if (getState) refreshMetricDevices(bound, getState);
  return bound;
}

export function deviceTypeFromEntity(entityId) {
  const domain = (entityId || "").split(".")[0];
  if (domain === "light") return "light";
  if (domain === "switch" || domain === "input_boolean") return "switch";
  if (domain === "binary_sensor") return "binary_sensor";
  if (domain === "sensor") return "sensor";
  if (domain === "cover") return "cover";
  if (domain === "fan") return "fan";
  if (domain === 'climate') return 'climate';
  if (domain === 'media_player') return 'media_player';
  if (domain === 'vacuum') return 'vacuum';
  if (domain === "scene" || domain === 'script') return "scene";
  if (domain === 'camera') return 'camera';
  return "switch";
}
