import * as THREE from 'three';
import { deviceState } from '../core/state/device-records.js';
import { floorState } from '../core/state/floor-state.js';
import { layoutState } from '../core/state/layout-state.js';
import { entities, furnitureGroup, requestRender } from '../renderer/scene/scene.js';
import { deviceModel, deviceScaleYLimit, modelDisplay } from '../domain/devices/device-presentation.js';
import { deviceArea, followsPosition } from '../domain/areas/areas.js';
import { renderedLightRgb } from '../domain/devices/light-color.js';
import { cachedModel } from '../renderer/geometry/model-parts.js';
import { whiteDevices } from './registry.js';
import { updateLoopStrip } from './lighting/models.js';
import { WALL_H } from '../core/constants.js';

const models = new Map();
const anchors = new WeakMap();
const point = new THREE.Vector3(), box = new THREE.Box3();

/** Origin is the installation point, so ceiling models extend downwards. */
export function buildDeviceModel(modelId) {
  const id = deviceModel(modelId)?.id;
  const build = whiteDevices.get(id);
  return build ? cachedModel(build, { unbatched: id === 'loop-light-strip-white' }) : new THREE.Group();
}

export function disposeDeviceModel(root) {
  root.traverse(child => {
    if (child.geometry && !child.geometry.userData.shared) child.geometry.dispose();
    if (child.userData._matBackup) {
      child.material?.dispose(); child.material = child.userData._matBackup; delete child.userData._matBackup;
    }
    if (child.userData.ownMaterial) child.material?.dispose();
  });
  root.removeFromParent();
}
export function updateDeviceModel(root, device) {
  root.position.set(device.x, device.y ?? 1.2, device.z);
  // Shared 3D pose: YXZ (yaw, then tilt, then roll). rotX/rotZ are optional
  // radians; strips use them to stand up against a wall while rotY stays yaw.
  root.rotation.order = 'YXZ';
  root.rotation.set(Number.isFinite(device.rotX) ? device.rotX : 0,
    Number.isFinite(device.rotY) ? device.rotY : 0,
    Number.isFinite(device.rotZ) ? device.rotZ : 0);
  // Strips keep a fixed cross-section: scale.y never stretches their thickness.
  const fixedY = !!deviceModel(device.modelId)?.span?.fixedY;
  root.scale.set(device.scale?.x || 1, fixedY ? 1 : device.scale?.y || 1, device.scale?.z || 1);
  root.userData.loopRounding = device.type === 'light' && device.light ? {
    radius: Number.isFinite(device.light.radius) ? device.light.radius : 0,
    open: device.light.openSide ?? 'none',
  } : null;
  updateLoopStrip(root);
  root.userData.name = device.name; root.userData.entityId = device.entityId; root.userData.type = device.type;
  root.userData.label = device.label;
  root.userData.layerId = device.layerId;
  const rgb = device.type === 'light' && renderedLightRgb(device);
  root.traverse(child => {
    if (!child.userData.deviceEmitter) return;
    const material = child.userData._matBackup || child.material;
    material.emissiveIntensity = device.on && (device.brightness ?? 100) > 0 ? .3 + (device.brightness ?? 100) / 100 * .7 : 0;
    const warm = THREE.MathUtils.clamp((6500 - (device.kelvin || 4000)) / 4500, 0, 1);
    if (rgb) material.emissive.setRGB(...rgb, THREE.SRGBColorSpace);
    else material.emissive.setRGB(1, 1 - warm * .28, 1 - warm * .65);
    if (child.userData._matBackup) child.material.emissiveIntensity = Math.max(.28, material.emissiveIntensity);
  });
  root.updateMatrixWorld(true);
}
export function syncDeviceModels() {
  const keep = new Set();
  let changed = false;
  if (!floorState.showAllFloors) for (const device of deviceState.devices) {
    const model = deviceModel(device.modelId);
    if (!model) continue;
    keep.add(device.id);
    let root = models.get(device.id);
    if (root && (!root.parent || root.userData.modelId !== model.id)) {
      if (entities.get(device.id) === root) entities.delete(device.id);
      disposeDeviceModel(root); models.delete(device.id); root = null;
      changed = true;
    }
    if (!root) {
      root = buildDeviceModel(model.id);
      root.userData = { kind: 'device', editable: true, type: device.type, id: device.id, deviceId: device.id, modelId: model.id, mount: model.mount || 'wall' };
      furnitureGroup.add(root); entities.set(device.id, root); models.set(device.id, root);
      changed = true;
    }
    updateDeviceModel(root, device);
    // Visibility is a fixture property only; light samples never read it.
    const shows = modelDisplay(device).showsMesh;
    if (root.visible !== shows) { root.visible = shows; changed = true; }
  }
  for (const [id, root] of models) if (!keep.has(id)) {
    if (entities.get(id) === root) entities.delete(id);
    disposeDeviceModel(root); models.delete(id);
    changed = true;
  }
  if (changed) document.dispatchEvent(new Event('device-models-change'));
  requestRender();
}
export function constrainDeviceModel(root, floorHeight = layoutState.floorHeight ?? WALL_H) {
  root.position.y = THREE.MathUtils.clamp(root.position.y, 0, floorHeight);
  const maxScale = deviceScaleYLimit(root.userData.modelId, root.position.y, floorHeight);
  root.scale.y = Math.min(root.scale.y, Math.max(.001, maxScale));
  updateLoopStrip(root);
  root.updateMatrixWorld(true);
}
export function getDeviceModel(id) { return models.get(id) || null; }
export function modelToDevice(root) {
  const device = deviceState.devices.find(item => item.id === root?.userData.deviceId);
  if (!device) return null;
  const trackArea = followsPosition(device) && (device.x !== root.position.x || device.z !== root.position.z)
    && (device.type === 'binary_sensor' || deviceModel(device.modelId)?.groupId === 'gas-safety-sensor');
  const previous = trackArea && deviceArea(device, layoutState.zones);
  device.x = root.position.x; device.y = root.position.y; device.z = root.position.z;
  device.rotY = root.rotation.y;
  device.scale = { x: root.scale.x, y: root.scale.y, z: root.scale.z };
  const areaChanged = trackArea && previous !== deviceArea(device, layoutState.zones);
  document.dispatchEvent(new CustomEvent('device-model-transform', { detail: { id: device.id, areaChanged } }));
  return device;
}
export function deviceLabelAnchor(device) {
  const root = getDeviceModel(device.id);
  if (!root) return { x: device.x, y: device.y ?? 1.2, z: device.z };
  let anchor = anchors.get(root);
  root.updateWorldMatrix(true, false);
  if (!anchor || !anchor.matrix.equals(root.matrixWorld)) {
    box.setFromObject(root);
    // Pure-light presets carry an empty group; anchor on the placement point.
    if (box.isEmpty()) anchor = { matrix: root.matrixWorld.clone(), x: device.x, y: device.y ?? 1.2, z: device.z };
    else { box.getCenter(point); point.y = box.max.y;
      anchor = { matrix: root.matrixWorld.clone(), x: point.x, y: point.y, z: point.z }; }
    anchors.set(root, anchor);
  }
  return { x: anchor.x, y: anchor.y, z: anchor.z };
}
