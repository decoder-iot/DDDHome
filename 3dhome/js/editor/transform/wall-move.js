import { state } from '../../core/state/state.js';
import { areaCenter, containsPoint, hasBoundary, validAreaBoundary } from '../../domain/areas/areas.js';
import { entities } from '../../renderer/scene/scene.js';
import { rebuildWallGeometry, reindexWall, wallEndpoints } from '../../renderer/scene/entities.js';
import { furnitureBindingFields } from '../../domain/layout/floor-data.js';
import { refreshAreas } from '../../ui/labels/overlays.js';
import { captureCurrentFloorData } from '../../features/floors/floors.js';
import { captureDeviceOrganization } from '../../domain/devices/device-organization.js';
import { canEditKind, kindEditHint } from '../canvas-layers.js';

function attachedOpenings(id) {
  return [...entities.values()].filter(o => ['door','window'].includes(o.userData.kind) && o.userData.wallId === id);
}

function positionOpenings(openings) {
  for (const { id, x, z, rotY } of openings || []) {
    const obj = entities.get(id);
    if (!obj) continue;
    obj.position.x = x;
    obj.position.z = z;
    obj.rotation.y = rotY;
    obj.updateMatrixWorld(true);
  }
}

// Keep offsets in wall space. Anchored resizes move the wall centre but
// should not drag its doors along the wall if the fixed end hasn't moved.
function openingPositions({ x,z,rotY:angle,length }, before) {
  const dx = Math.cos(angle), dz = -Math.sin(angle);
  const shift = length === before.length ? 0 : (x - before.x) * dx + (z - before.z) * dz;
  const next = [];
  for (const o of before.openings) {
    const at = (o.x - before.x) * Math.cos(before.rotY) - (o.z - before.z) * Math.sin(before.rotY) - shift;
    if (Math.abs(at) + o.width / 2 + .04 > length / 2 + 1e-6) return false;
    next.push({ id: o.id, x: x + at * dx, z: z + at * dz, rotY: o.rotY + angle - before.rotY });
  }
  return next;
}

// Compute and validate the entire junction before moving any other object.
// An endpoint is shared only if it coincides, not just because a wall is close.
function planWallMove(wall, before) {
  const pose=transformSnapshot(wall);
  const changes=[{ object:wall, pose, before }];
  const areas=[];
  let previous;
  if (state.linkWallEnds) {
    const old=wallEndpoints({position:before,rotation:{y:before.rotY},userData:before});
    const end=wallEndpoints(wall);
    const remap=(x,z)=>{
      for (const i of [1,2]) {
        const a=old['x'+i], b=old['z'+i], p=end['x'+i], q=end['z'+i];
        if (Math.hypot(a-x,b-z)<.001 && Math.hypot(p-a,q-b)>.000001) return {x:p,z:q};
      }
    };
    for (const other of entities.values()) {
      if (other===wall || other.userData.kind!=='wall') continue;
      const {x1,z1,x2,z2}=wallEndpoints(other);
      const first=remap(x1,z1), second=remap(x2,z2);
      if (!first && !second) continue;
      const a=first || {x:x1,z:z1}, b=second || {x:x2,z:z2};
      const length=Math.hypot(b.x-a.x,b.z-a.z);
      if (length<.2) return '联动后相邻墙过短';
      changes.push({object:other,before:entitySnapshot(other),pose:{
        x:(a.x+b.x)/2,z:(a.z+b.z)/2,rotY:-Math.atan2(b.z-a.z,b.x-a.x),length
      }});
    }
    for (const zone of state.zones) {
      if (!hasBoundary(zone)) continue;
      const points=zone.points.map(p=>remap(p.x,p.z) || p);
      if (!points.some((p,i)=>p!==zone.points[i])) continue;
      if (!canEditKind('zone')) return '墙体移动会联动区域，' + kindEditHint('zone');
      if (!validAreaBoundary(points)) return '联动后区域边界交叉或重叠';
      areas.push({zone,points});
    }
    if (changes.length>1 || areas.length) {
      previous=captureCurrentFloorData();
      Object.assign(previous.walls.find(w=>w.id===before.id),old);
    }
  }
  for (const change of changes) {
    if (change.before.openings.length && !canEditKind('door')) return '墙体移动会联动门窗，' + kindEditHint('door');
    change.openings=openingPositions(change.pose,change.before);
    if (!change.openings) return '墙长不足以容纳门窗，请先调整门窗位置';
  }
  return {changes,areas,previous};
}

function applyWallMove({changes,areas}) {
  for (const {object,pose,openings} of changes) {
    object.position.x=pose.x;object.position.z=pose.z;
    object.rotation.y=pose.rotY;
    object.userData.length=object.userData._baseLength=pose.length;
    positionOpenings(openings);
    reindexWall(object);
  }
  for (const {object} of changes.slice(1)) rebuildWallGeometry(object);
  for (const {zone,points} of areas) {
    zone.points=points;
    if (!containsPoint(points,zone)) Object.assign(zone,areaCenter(points));
  }
  if (areas.length) refreshAreas();
}

function entitySnapshot(obj) {
  if (!obj?.userData?.id) return null;
  const u = obj.userData;
  return {
    id: u.id, kind: u.kind, type: u.type, name: u.name,
    x: obj.position.x, y: obj.position.y, z: obj.position.z, rotY: obj.rotation.y,
    scale: { x: obj.scale.x, y: obj.scale.y, z: obj.scale.z },
    width: u.width, height: u.height, thickness: u.thickness, length: u.length,
    openAngle: u.openAngle, sillHeight: u.sillHeight, wallId: u.wallId,
    ...(u.kind === 'furniture' ? furnitureBindingFields(u) : { entityId: u.entityId }),
    feedbackDeviceId: u.feedbackDeviceId,
    openness: u.openness, running: u.running, fanSpeed: u.fanSpeed,
    rounding: u.rounding, oval: u.oval, batchControl: u.batchControl,
    label: u.label ? { ...u.label } : undefined, modelHidden: !!u.modelHidden,
    ...(u.kind === 'device' ? { deviceOrganization: captureDeviceOrganization(state) } : {}),
    ...(u.kind === 'wall' ? { openings: attachedOpenings(u.id).map(entitySnapshot) } : {}),
  };
}

function transformSnapshot(obj) {
  return obj ? {
    x: obj.position.x, y: obj.position.y, z: obj.position.z, rotY: obj.rotation.y,
    sx: obj.scale.x, sy: obj.scale.y, sz: obj.scale.z,
    length: obj.userData?.length,
  } : null;
}

function transformsDiffer(a, b) {
  if (!a || !b) return false;
  return ["x", "y", "z", "rotY", "sx", "sy", "sz", "length"].some((k) =>
    Number.isFinite(a[k]) && Number.isFinite(b[k]) && Math.abs(a[k] - b[k]) > 1e-6
  );
}

export { attachedOpenings, positionOpenings, planWallMove, applyWallMove, entitySnapshot, transformSnapshot, transformsDiffer };
