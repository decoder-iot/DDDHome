import * as THREE from 'three';
import { floorState } from '../../core/state/floor-state.js';
import { home, deviceLights, requestRender } from '../scene/scene.js';
import { requestFrame } from '../scene/frame-loop.js';
import { lightProfile, lightOrigin } from '../../domain/devices/light-profile.js';
import { DEVICE_LIGHT_INTENSITY, DEVICE_LIGHT_DISTANCE, balancedLightTargets, fadeLightIntensity } from './light-balance.js';
import { upsertLineSource, removeLineSource, lineSources, activeLineSources, writeLineUniforms, pruneLineSources } from './light-lines.js';
import { renderedLightRgb } from '../../domain/devices/light-color.js';
import { modelDisplay } from '../../domain/devices/device-presentation.js';

let lightMarkersDirty = true;
let lightsFading = false;
const lightMarkerGeometry = new THREE.BufferGeometry();
const lightMarkers = new THREE.Points(lightMarkerGeometry, new THREE.PointsMaterial({
  size: 0.13, vertexColors: true, transparent: true, opacity: 0.9,
  depthWrite: false, toneMapped: false,
}));
lightMarkers.name = 'device-light-feedback';
lightMarkers.userData.canvasKind = 'device';
lightMarkers.frustumCulled = false;
home.add(lightMarkers);

/** Dispose one point light (strips no longer own any PointLight objects). */
export function disposeDeviceLight(light) {
  light.removeFromParent();
  light.dispose();
}

function kelvinToColor(k) {
  const t = k / 100;
  let r, g, b;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = 255;
  }
  const clamp = (v) => Math.max(0, Math.min(255, v)) / 255;
  // Kelvin formulas yield display RGB. Three lights use a linear working space.
  const color = new THREE.Color(clamp(r), clamp(g), clamp(b)).convertSRGBToLinear();
  // Warm lamps are contrasted with the blue night sky. Leave daylight white neutral.
  const warm = 1 - THREE.MathUtils.smoothstep(k, 3000, 6200);
  color.g *= 1 - .36 * warm;
  color.b *= 1 - .41 * warm;
  return color;
}

let lightPoints = [];
function deviceLightColor(dev) {
  const rgb = renderedLightRgb(dev);
  return rgb ? new THREE.Color().setRGB(...rgb, THREE.SRGBColorSpace) : kelvinToColor(dev.kelvin || 4000);
}

function markLightFeedbackDirty() {
  lightMarkersDirty = true;
}

function pointLightFor(dev, floorId, sourceId) {
  let pl = deviceLights.get(dev.id);
  if (!pl) {
    // All-floor labels use qualified IDs; keep the same light through the handoff.
    for (const [key, existing] of deviceLights) {
      if (existing.userData.floorId === floorId && existing.userData.sourceId === sourceId) {
        pl = existing;
        deviceLights.delete(key);
        deviceLights.set(dev.id, pl);
        break;
      }
    }
  }
  if (!pl) {
    pl = new THREE.PointLight(0xfff0d0, 0, DEVICE_LIGHT_DISTANCE, 2);
    pl.castShadow = false;
    pl.visible = false;
    home.add(pl);
    deviceLights.set(dev.id, pl);
  }
  return pl;
}

const rawIntensityOf = source => source.level * DEVICE_LIGHT_INTENSITY * (source.power ?? 1);

export function tickDeviceLights(dt, readDevices) {
  if (home.children.some(child => child.userData?.isStackedFloor)) {
    for (const dev of readDevices()) {
      const origin = lightOrigin(dev);
      const light = deviceLights.get(dev.id);
      if (light && (light.position.x !== origin.x || light.position.y !== origin.y || light.position.z !== origin.z)) {
        light.position.set(origin.x, origin.y, origin.z);
        lightMarkersDirty = true;
      }
      const line = lineSources.get(dev.id);
      if (line && (line.x !== origin.x || line.y !== origin.y || line.z !== origin.z)) {
        line.x = origin.x; line.y = origin.y; line.z = origin.z;
        lightMarkersDirty = true;
      }
    }
  }
  if (lightMarkersDirty) {
    lightPoints = [...deviceLights.values()];
    // One balance entry per logical source: a point lamp or a whole strip.
    const sources = [];
    for (const light of lightPoints) sources.push({
      id: light.id, x: light.position.x, y: light.position.y, z: light.position.z,
      floorId: light.userData.floorId, intensity: light.userData.rawIntensity || 0,
    });
    for (const line of activeLineSources()) sources.push({
      id: line.key, x: line.x, y: line.y, z: line.z,
      floorId: line.floorId, intensity: line.rawIntensity || 0,
    });
    const targets = balancedLightTargets(sources);
    for (const light of lightPoints) {
      const target = targets.get(light.id) || 0;
      if (light.userData.targetIntensity !== target) {
        light.userData.fadeFrom = light.intensity;
        light.userData.fadeElapsed = 0;
        light.userData.targetIntensity = target;
      }
    }
    for (const line of lineSources.values()) {
      const target = targets.get(line.key) || 0;
      if (line.target !== target) {
        line.fadeFrom = line.current;
        line.fadeElapsed = 0;
        line.target = target;
      }
    }
    writeLineUniforms();
    // Fixture markers follow the mesh; a hidden fitting keeps its light but
    // must not leave a stray dot behind in the 3D view.
    const lit = readDevices().filter(dev => dev.modelId && modelDisplay(dev).showsMesh
      && dev.type === 'light' && dev.on && dev.brightness > 0);
    if (!lightMarkerGeometry.getAttribute('position') || lightMarkerGeometry.getAttribute('position').count < lit.length) {
      lightMarkerGeometry.dispose();
      const capacity = Math.max(16, lit.length * 2);
      lightMarkerGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage));
      lightMarkerGeometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage));
    }
    const positions = lightMarkerGeometry.getAttribute('position').array;
    const colors = lightMarkerGeometry.getAttribute('color').array;
    lit.forEach((dev, i) => {
      positions.set([dev.x, (dev.y ?? 1.2) + 0.15, dev.z], i * 3);
      const color = deviceLightColor(dev).multiplyScalar(0.4 + dev.brightness / 160);
      colors.set([color.r, color.g, color.b], i * 3);
    });
    lightMarkerGeometry.getAttribute('position').needsUpdate = true;
    lightMarkerGeometry.getAttribute('color').needsUpdate = true;
    lightMarkerGeometry.setDrawRange(0, lit.length);
    lightMarkers.visible = lit.length > 0;
    lightMarkersDirty = false;
    lightsFading = true;
    requestRender();
  }
  if (!lightsFading) return false;
  lightsFading = false;
  let changed = false;
  for (const light of lightPoints) {
    const target = Math.max(0, light.userData.targetIntensity || 0);
    light.userData.fadeElapsed = (light.userData.fadeElapsed || 0) + Math.max(0, dt);
    const next = fadeLightIntensity(light.userData.fadeFrom || 0, target, light.userData.fadeElapsed);
    changed ||= next !== light.intensity;
    light.intensity = next;
    light.visible = next > 0;
    lightsFading ||= next !== target;
  }
  for (const line of lineSources.values()) {
    const target = Math.max(0, line.target || 0);
    line.fadeElapsed = (line.fadeElapsed || 0) + Math.max(0, dt);
    const next = fadeLightIntensity(line.fadeFrom || 0, target, line.fadeElapsed);
    changed ||= next !== line.current;
    line.current = next;
    lightsFading ||= next !== target;
  }
  if (changed) writeLineUniforms();
  if (lightsFading) requestFrame();
  else pruneLineSources();
  return changed;
}

export function syncDeviceLight(dev) {
  const source = lightProfile(dev);
  if (!source) {
    const existing = deviceLights.get(dev.id);
    if (existing) {
      existing.userData.rawIntensity = 0;
      markLightFeedbackDirty();
    }
    const line = lineSources.get(dev.id);
    if (line) {
      line.rawIntensity = 0;
      markLightFeedbackDirty();
      requestRender();
    }
    return;
  }
  const floorId = dev.floorId || floorState.activeFloorId;
  const sourceId = dev.sourceId || dev.id;
  if (source.shape !== 'point') {
    // Strips are shader-integrated (light-lines.js); drop any stale PointLight.
    const existing = deviceLights.get(dev.id);
    if (existing) {
      disposeDeviceLight(existing);
      deviceLights.delete(dev.id);
    }
    upsertLineSource({ key: dev.id, profile: source, color: deviceLightColor(dev),
      rawIntensity: rawIntensityOf(source), floorId, sourceId });
    markLightFeedbackDirty();
    requestRender();
    return;
  }
  removeLineSource(dev.id);
  const pl = pointLightFor(dev, floorId, sourceId);
  pl.position.set(source.origin.x, source.origin.y, source.origin.z);
  pl.color.copy(deviceLightColor(dev));
  pl.userData.beam = source.beam;
  pl.userData.floorId = floorId;
  pl.userData.sourceId = sourceId;
  pl.userData.rawIntensity = rawIntensityOf(source);
  markLightFeedbackDirty();
  requestRender();
}

export function syncDeviceLights(lightDevices) {
  const lightIds = new Set();
  for (const dev of lightDevices) {
    if (dev.type !== 'light') continue;
    lightIds.add(dev.id);
    syncDeviceLight(dev);
  }
  for (const [id, pl] of deviceLights) {
    if (!lightIds.has(id)) {
      disposeDeviceLight(pl);
      deviceLights.delete(id);
      markLightFeedbackDirty();
    }
  }
  for (const id of [...lineSources.keys()]) {
    if (!lightIds.has(id)) {
      removeLineSource(id);
      markLightFeedbackDirty();
    }
  }
  markLightFeedbackDirty();
}
