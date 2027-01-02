import { state } from '../core/state/state.js';
import { captureAreas, restoreAreas } from '../domain/areas/areas.js';
import { toast } from '../ui/utils.js';
import { entities, applyModelPalette, requestRender } from '../renderer/scene/scene.js';
import { createWall, removeWallById, rebuildWallGeometry, rebuildAllWallOpenings, reindexWall, wallEndpoints } from '../renderer/scene/entities.js';
import { kitchenSpec } from '../domain/bindings/kitchen-bindings.js';
import { laundrySpec } from '../domain/bindings/laundry-bindings.js';
import { furnitureBindingFields } from '../domain/layout/floor-data.js';
import { setUndoApplier } from '../core/history/undo.js';
import { refreshAreas, getZone, openZonePanel, closeZonePanel } from '../ui/labels/overlays.js';
import { applyFloorSnapshot, applyFloorNameHistory, captureCurrentFloorData, scheduleAutoSave } from '../features/floors/floors.js';
import { swapFloorTransaction } from '../core/history/edit-history.js';
import { applyDeviceOrganizationHistory } from '../core/history/device-organization-history.js';
import { canEditKind } from './canvas-layers.js';
import { applyBindingHistory } from '../devices/entity-bindings.js';
import { historyTouchesFrozen, snapshotTouchesFrozen } from './editor-layers.js';
import { refreshDeviceViews } from '../core/state/device-state.js';
import { positionOpenings, entitySnapshot, transformSnapshot } from './transform/wall-move.js';
import { deviceStore } from '../core/state/device-records.js';

export function installEditorHistory({
  beforeReplay, synchronizeEditedEntity, restoreEntity, removeEntity, deselect, refreshEditPanel
}) {
  setUndoApplier((action) => {
    beforeReplay();
    if (historyTouchesFrozen(action, entities)) {
      toast('该操作涉及冻结图层，请先解冻', 'warn');
      return null;
    }
    if (action.type === 'floorName') return applyFloorNameHistory(action);
    if (action.type === 'deviceOrganization') return applyDeviceOrganizationHistory(action);
    if (action.type === 'entityBindings') return applyBindingHistory(action);
    if (action.type === 'modelPalette') {
      const inverse = { type: 'modelPalette', value: state.modelPalette };
      applyModelPalette(action.value);
      scheduleAutoSave();
      return inverse;
    }
    if (action.type === 'areaTransaction') {
      const inverse = { type: 'areaTransaction', value: captureAreas(state) };
      const selected = state.selectedZoneId;
      restoreAreas(state, action.value);
      if (selected && !getZone(selected)) closeZonePanel();
      refreshAreas();
      if (state.selectedZoneId && canEditKind('zone')) openZonePanel(state.selectedZoneId);
      return inverse;
    }
    if (action.type === "floorTransaction") {
      const current = captureCurrentFloorData();
      const swapped = swapFloorTransaction(action, current);
      if (!swapped) return null;
      if (snapshotTouchesFrozen(current, swapped.next, action)) {
        toast('该操作涉及冻结图层，请先解冻', 'warn');
        return null;
      }
      applyFloorSnapshot(swapped.next, { clearHistory: false });
      scheduleAutoSave();
      toast(`已恢复：${action.label || "墙体绘制"}`);
      return swapped.inverse;
    } else if (action.type === "addWalls") {
      const walls = (action.ids || []).map((id) => {
        const wall = entities.get(id);
        return wall
          ? { id, name: wall.userData.name, ...wallEndpoints(wall), height: wall.userData.height, thickness: wall.userData.thickness }
          : null;
      }).filter(Boolean);
      for (const id of action.ids || []) removeWallById(id, { recordUndo: false, deselectFn: deselect });
      toast("已撤销：添加墙体");
      scheduleAutoSave();
      return { type: "delWalls", walls };
    } else if (action.type === "delWalls") {
      const ids = [];
      for (const w of action.walls || []) {
        createWall(w.x1, w.z1, w.x2, w.z2, {
          id: w.id,
          name: w.name,
          height: w.height,
          recordUndo: false,
          skipJoin: true,
        });
        ids.push(w.id);
      }
      rebuildAllWallOpenings();
      toast("已撤销：删除墙体");
      scheduleAutoSave();
      return { type: "addWalls", ids };
    } else if (action.type === "addEntities") {
      const snapshots = (action.ids || []).map(removeEntity).filter(Boolean);
      deselect(false);
      scheduleAutoSave();
      return { type: "delEntities", entities: snapshots };
    } else if (action.type === "delEntities") {
      const ids = (action.entities || []).map(restoreEntity).filter(Boolean).map((obj) => obj.userData.id);
      rebuildAllWallOpenings();
      scheduleAutoSave();
      return { type: "addEntities", ids };
    } else if (action.type === "addDevices") {
      const ids = new Set((action.devices || []).map((d) => d.id));
      deviceStore.removeMany(ids);
      refreshDeviceViews({ rebuildLabels: true, save: true });
      return { type: "delDevices", devices: (action.devices || []).map((d) => ({ ...d })) };
    } else if (action.type === "delDevices") {
      deviceStore.add(...(action.devices || []).map((d) => ({ ...d })));
      refreshDeviceViews({ rebuildLabels: true, save: true });
      return { type: "addDevices", devices: (action.devices || []).map((d) => ({ ...d })) };
    } else if (action.type === "editDevice") {
      const dev = state.devices.find((d) => d.id === action.id);
      if (!dev) return null;
      const current = structuredClone(dev);
      Object.assign(dev, structuredClone(action.value));
      refreshDeviceViews({ rebuildLabels: true, save: true });
      return { type: "editDevice", id: action.id, value: current };
    } else if (action.type === "transformEntity") {
      const obj = entities.get(action.id);
      if (!obj) return null;
      const current = transformSnapshot(obj);
      const v = action.value;
      obj.position.x = v.x;
      obj.position.y = Number.isFinite(v.y) ? v.y : 0;
      obj.position.z = v.z;
      obj.rotation.y = v.rotY;
      obj.scale.set(v.sx, v.sy, v.sz);
      if (Number.isFinite(v.length)) obj.userData.length = v.length;
      if (obj.userData.kind === "wall") {
        rebuildWallGeometry(obj);
        reindexWall(obj);
      }
      if (obj.userData.kind === "door" || obj.userData.kind === "window") rebuildAllWallOpenings();
      scheduleAutoSave();
      requestRender();
      return { type: "transformEntity", id: action.id, value: current };
    } else if (action.type === "editEntity") {
      const obj = entities.get(action.id);
      if (!obj) return null;
      const current = entitySnapshot(obj);
      const v = action.value;
      obj.position.set(v.x, Number.isFinite(v.y) ? v.y : 0, v.z);
      obj.rotation.y = v.rotY;
      obj.scale.set(v.scale.x, v.scale.y, v.scale.z);
      const preserveLiveState = !!current.entityId && current.entityId === v.entityId;
      positionOpenings(v.openings);
      for (const key of ["name", "width", "height", "thickness", "length", "openAngle", "sillHeight", "wallId", "entityId", "feedbackDeviceId", "openness", "running", "fanSpeed", "label", "modelHidden", "rounding", "oval", "batchControl"]) {
        if (preserveLiveState && ['openness', 'running', 'fanSpeed'].includes(key)) continue;
        obj.userData[key] = v[key];
      }
      if (kitchenSpec(v.type) || laundrySpec(v.type)) {
        delete obj.userData.metricBindings;
        Object.assign(obj.userData, furnitureBindingFields(v));
      }
      synchronizeEditedEntity(obj);
      refreshEditPanel();
      scheduleAutoSave();
      requestRender();
      return { type: "editEntity", id: action.id, value: current };
    }
    return null;
  }, toast);
}
