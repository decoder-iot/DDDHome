import * as THREE from 'three';
import { state } from '../../core/state/state.js';
import { snap as snapVal } from '../../ui/utils.js';
import { GRID, WALL_T, OPENING_SNAP_DIST } from '../../core/constants.js';
import { canvas, camera, raycaster, pointer, floorPlane, entities } from '../../renderer/scene/scene.js';
import { wallEndpoints } from '../../renderer/scene/entities.js';
import { findOpeningOnSegments } from '../../domain/layout/draw-geom.js';
import { isKindVisible } from '../canvas-layers.js';
import { furnitureSnapTargets } from './furniture-snap.js';
import { defaultOpeningSize } from '../drawing/wall-openings.js';

function findNearestWallAtScreen(clientX, clientY, maxPx) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  let best = null;
  let bestD = maxPx;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (const [, obj] of entities) {
    if (obj.userData?.kind !== "wall") continue;
    const ep = wallEndpoints(obj);
    a.set(ep.x1, 0.05, ep.z1).project(camera);
    b.set(ep.x2, 0.05, ep.z2).project(camera);
    // skip if both behind camera
    if (a.z > 1 && b.z > 1) continue;
    const ax = (a.x * 0.5 + 0.5) * rect.width + rect.left;
    const ay = (-a.y * 0.5 + 0.5) * rect.height + rect.top;
    const bx = (b.x * 0.5 + 0.5) * rect.width + rect.left;
    const by = (-b.y * 0.5 + 0.5) * rect.height + rect.top;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 1e-6) {
      t = ((clientX - ax) * dx + (clientY - ay) * dy) / lenSq;
      t = Math.max(0, Math.min(1, t));
    }
    const px = ax + dx * t;
    const py = ay + dy * t;
    const d = Math.hypot(clientX - px, clientY - py);
    if (d < bestD) {
      bestD = d;
      best = obj;
    }
  }
  return best;
}

// About ten screen pixels in plan view, bounded so zooming out never pulls
// a wall or piece of furniture across a distant gap.
function planPixelSize() {
  if (!camera.isOrthographicCamera) return .014;
  // The editor uses camera view offsets to fit the area between the panels.
  return 2 / (camera.projectionMatrix.elements[5] * Math.max(1, canvas.clientHeight));
}

function magnetRadius() {
  return THREE.MathUtils.clamp(planPixelSize() * 10, .065, .18);
}

function furnitureTargets(object) {
  const walls = isKindVisible('wall') ? collectWallSegments() : [];
  return furnitureSnapTargets(object, walls, entities.values());
}

function collectWallSegments() {
  const segs = [];
  for (const [, obj] of entities) {
    if (obj.userData?.kind !== "wall") continue;
    const ep = wallEndpoints(obj);
    segs.push({
      id: obj.userData.id,
      x1: ep.x1,
      z1: ep.z1,
      x2: ep.x2,
      z2: ep.z2,
      thickness: obj.userData.thickness,
      obj,
    });
  }
  return segs;
}

function setPointerFromEvent(e) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
}

function hitFloorRaw(e) {
  setPointerFromEvent(e);
  raycaster.setFromCamera(pointer, camera);
  const hit = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(floorPlane, hit)) {
    hit.y = 0;
    return hit;
  }
  return null;
}

function hitFloor(e) {
  const hit = hitFloorRaw(e);
  if (!hit) return null;
  if (state.snapEnabled) {
    hit.x = snapVal(hit.x, GRID);
    hit.z = snapVal(hit.z, GRID);
  }
  return hit;
}

/** Snap object to nearest wall if within 0.3m */
function projectedFurnitureExtent(obj, nx, nz, side) {
  let extent = 0;
  obj.updateWorldMatrix(true, true);
  const point = new THREE.Vector3();
  const origin = obj.getWorldPosition(new THREE.Vector3());
  obj.traverseVisible((part) => {
    if (!part.isMesh || !part.geometry || part.userData?.pickProxy) return;
    if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
    const box = part.geometry.boundingBox;
    if (!box || box.isEmpty()) return;
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        for (const z of [box.min.z, box.max.z]) {
          point.set(x, y, z).applyMatrix4(part.matrixWorld).sub(origin);
          extent = Math.max(extent, -(point.x * nx + point.z * nz) * side);
        }
      }
    }
  });
  return extent;
}

function applyFurnitureWallSnap(obj) {
  if (obj?.userData?.kind !== "furniture") return false;
  const px = obj.position.x;
  const pz = obj.position.z;
  const SNAP_DIST = 0.3;
  let bestDist = SNAP_DIST;
  let bestX = null;
  let bestZ = null;

  for (const [, wall] of entities) {
    if (wall.userData?.kind !== "wall") continue;
    const ep = wallEndpoints(wall);
    const dx = ep.x2 - ep.x1;
    const dz = ep.z2 - ep.z1;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 1e-6) continue;
    let t = ((px - ep.x1) * dx + (pz - ep.z1) * dz) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const cx = ep.x1 + t * dx;
    const cz = ep.z1 + t * dz;
    const nx = -dz / Math.sqrt(lenSq);
    const nz = dx / Math.sqrt(lenSq);
    const side = (px - cx) * nx + (pz - cz) * nz >= 0 ? 1 : -1;
    const clearance = projectedFurnitureExtent(obj, nx, nz, side) + WALL_T / 2 + 0.05;
    const gap = Math.max(0, Math.hypot(px - cx, pz - cz) - clearance);
    if (gap < bestDist) {
      bestDist = gap;
      bestX = cx + nx * clearance * side;
      bestZ = cz + nz * clearance * side;
    }
  }
  if (bestX !== null) {
    obj.position.x = bestX;
    obj.position.z = bestZ;
    return true;
  }
  return false;
}

function openingWidthOf(obj) {
  const k = obj?.userData?.kind;
  if (k === "window") return obj.userData.width || 1.2;
  return obj?.userData?.width || 0.85;
}

function openingPoint(raw, kind) {
  if (!raw) return null;
  const { width } = defaultOpeningSize(kind);
  const snap = findOpeningOnSegments(raw.x, raw.z, collectWallSegments(), width, OPENING_SNAP_DIST, state.snapEnabled ? GRID : 0);
  if (!snap) return null;
  const size = defaultOpeningSize(kind, entities.get(snap.id).userData.height);
  return size && { ...snap, ...size };
}

export { findNearestWallAtScreen, planPixelSize, magnetRadius, furnitureTargets, collectWallSegments, setPointerFromEvent, hitFloorRaw, hitFloor, applyFurnitureWallSnap, openingWidthOf, openingPoint };
