import * as THREE from 'three';
import { floorState } from '../../core/state/floor-state.js';
import { home, deviceLights, requestRender } from '../scene/scene.js';
import { requestFrame } from '../scene/frame-loop.js';
import { lightSource, deviceLightHeight } from '../../domain/devices/light-source.js';
import { DEVICE_LIGHT_INTENSITY, DEVICE_LIGHT_DISTANCE, balancedLightTargets, fadeLightIntensity } from './light-balance.js';
import { distributeDeviceLights, disposeDeviceLight } from './light-distribution.js';
import { renderedLightRgb } from '../../domain/devices/light-color.js';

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

export function tickDeviceLights(dt, readDevices) {
  if (home.children.some(child => child.userData?.isStackedFloor)) {
    for (const dev of readDevices()) {
      const light = deviceLights.get(dev.id);
      const y = deviceLightHeight(dev);
      if (light && (light.position.x !== dev.x || light.position.y !== y || light.position.z !== dev.z)) {
        light.position.set(dev.x, y, dev.z);
        lightMarkersDirty = true;
      }
    }
  }
  if (lightMarkersDirty) {
    lightPoints = distributeDeviceLights(deviceLights.values());
    const targets = balancedLightTargets(lightPoints.map(light => ({
      id: light.id, x: light.position.x, y: light.position.y, z: light.position.z,
      floorId: light.userData.floorId, intensity: (light.userData.rawIntensity || 0) / (light.userData.sampleCount || 1),
    })));
    for (const light of lightPoints) {
      const target = targets.get(light.id) || 0;
      if (light.userData.targetIntensity !== target) {
        light.userData.fadeFrom = light.intensity;
        light.userData.fadeElapsed = 0;
        light.userData.targetIntensity = target;
      }
    }
    const lit = readDevices().filter(dev => dev.modelId && dev.type === 'light' && dev.on && dev.brightness > 0);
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
  if (lightsFading) requestFrame();
  return changed;
}

export function syncDeviceLight(dev) {
  const source = lightSource(dev);
  if (!source) {
    const existing = deviceLights.get(dev.id);
    if (existing) {
      existing.userData.rawIntensity = 0;
      markLightFeedbackDirty();
    }
    return;
  }
  let pl = deviceLights.get(dev.id);
  // All-floor labels use qualified IDs; keep the same light through the handoff.
  if (!pl) {
    for (const [key, existing] of deviceLights) {
      if (existing.userData.floorId === (dev.floorId || floorState.activeFloorId)
          && existing.userData.sourceId === (dev.sourceId || dev.id)) {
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
  pl.position.set(source.x, source.y, source.z);
  pl.color.copy(deviceLightColor(dev));
  pl.userData.stripLength = source.length;
  pl.userData.stripYaw = source.yaw;
  pl.userData.floorId = dev.floorId || floorState.activeFloorId;
  pl.userData.sourceId = dev.sourceId || dev.id;
  pl.userData.rawIntensity = source.level * DEVICE_LIGHT_INTENSITY;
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
  markLightFeedbackDirty();
}
