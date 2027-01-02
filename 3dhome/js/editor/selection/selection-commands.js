import { state, nextId } from '../../core/state/state.js';
import { assignDeviceArea } from '../../domain/areas/areas.js';
import { toast, $, hidePanel, showConfirm } from '../../ui/utils.js';
import { transform, entities, requestRender } from '../../renderer/scene/scene.js';
import { createWall, createFurniture, removeWallById, rebuildOpeningsFor, wallEndpoints } from '../../renderer/scene/entities.js';
import { furnitureBindingFields } from '../../domain/layout/floor-data.js';
import { pushUndo } from '../../core/history/undo.js';
import { captureCurrentFloorData, scheduleAutoSave, isFloorSceneReady } from '../../features/floors/floors.js';
import { createFloorTransaction } from '../../core/history/edit-history.js';
import { transactDeviceOrganization } from '../../core/history/device-organization-history.js';
import { removeDeviceOrganization } from '../../domain/devices/device-organization.js';
import { labelSettings } from '../../domain/devices/device-presentation.js';
import { canEditKind, kindEditHint } from '../canvas-layers.js';
import { animatedFurniture } from '../../furniture/furniture.js';
import { attachedOpenings, entitySnapshot } from '../transform/wall-move.js';
import { deviceStore } from '../../core/state/device-records.js';

export function createSelectionCommands({
  openDevicePanel, syncFurnitureBinding, selectionActive, cancelEditorGesture, removeEntity, setEntityHighlight, restoreOrbit, deselect, selectEntity, refreshEditPanel
}) {
  function deleteSelected() {
    if (!state.editMode) return;
    const kind = state.selected?.userData.kind || (state.selectedDeviceId || state.selectedCollectionId ? 'device' : 'zone');
    if (!canEditKind(kind)) return;
    if (selectionActive()) cancelEditorGesture();
    if (state.selected?.userData.kind === 'device') {
      const id = state.selected.userData.id;
      deselect();
      transactDeviceOrganization('删除设备', draft => removeDeviceOrganization(draft, { kind: 'device', id }));
      hidePanel('control-panel'); return;
    }
    if (!state.selected) {
      if (state.selectedCollectionId) {
        transactDeviceOrganization('解散合集', draft => removeDeviceOrganization(draft, { kind: 'collection', id: state.selectedCollectionId }));
        state.selectedCollectionId = null;
        hidePanel('collection-panel');
        return;
      }
      if (state.selectedDeviceId) {
        const dev = state.devices.find((item) => item.id === state.selectedDeviceId);
        if (dev) {
          transactDeviceOrganization('删除设备', draft => removeDeviceOrganization(draft, { kind: 'device', id: dev.id }));
          state.selectedDeviceId = null;
          hidePanel('control-panel');
          toast("已删除设备");
          return;
        }
      }
      if (state.selectedZoneId) { $('btn-delete-zone')?.click(); return; }
      toast("请先选中对象");
      return;
    }
    const u = state.selected.userData;
    if (u.kind === "wall") {
      const openings = attachedOpenings(u.id);
      if (openings.length) {
        if (!canEditKind('door')) return toast(kindEditHint('door'), 'warn');
        const wall = state.selected;
        void showConfirm(`这面墙上有 ${openings.length} 个门窗。将随墙一起删除，可一并撤销。`,
          { title: '删除墙体和门窗', confirmText: '一起删除', danger: true }).then(ok => {
          if (!ok || !state.editMode || !isFloorSceneReady() || state.selected !== wall ||
            !canEditKind('wall') || !canEditKind('door')) return;
          const before = captureCurrentFloorData();
          deselect();
          removeWallById(u.id);
          for (const item of openings) removeEntity(item.userData.id);
          pushUndo(createFloorTransaction(before, captureCurrentFloorData(), '删除墙体和门窗'));
          requestRender();
        });
        return;
      }
      removeWallById(u.id, { recordUndo: true, deselectFn: deselect });
      state.selected = null;
      transform.detach();
      transform.visible = false;
      transform.enabled = false;
      restoreOrbit();
      refreshEditPanel();
      toast("已删除墙体");
      return;
    }
    setEntityHighlight(state.selected, false);
    transform.detach();
    transform.visible = false;
    transform.enabled = false;
    restoreOrbit();
    const gone = state.selected;
    const snap = entitySnapshot(gone);
    gone.parent?.remove(gone);
    entities.delete(u.id);
    animatedFurniture.delete(gone);
    if (snap) pushUndo({ type: "delEntities", entities: [snap] });
    state.selected = null;
    if (u.kind === "door" || u.kind === "window") rebuildOpeningsFor(gone);
    refreshEditPanel();
    scheduleAutoSave();
    toast("已删除");
  }

  function duplicateSelected({ shareBinding = false } = {}) {
    if (!state.editMode) return;
    if (selectionActive()) cancelEditorGesture();
    if (state.selectedDeviceId && canEditKind('device')) {
      const source = state.devices.find(item => item.id === state.selectedDeviceId);
      if (!source) return;
      const { metricView: _runtime, ...device } = source;
      const copy = structuredClone(device);
      copy.id = nextId('dev'); copy.collectionId = null;
      if (!shareBinding) {
        copy.entityId = null;
        delete copy.metricBindings;
        delete copy.haUnavailable;
      }
      copy.name = `${source.name} 副本`; copy.nameLocked = true; copy.x += .5; copy.z += .5;
      copy.roomAuto = true;
      assignDeviceArea(copy, state.zones);
      transactDeviceOrganization('复制设备', () => deviceStore.add(copy));
      openDevicePanel(copy.id); return;
    }
    if (!state.selected) {
      toast("请先选中对象");
      return;
    }
    const u = state.selected.userData;
    if (!canEditKind(u.kind)) return;
    if (u.kind === "furniture") {
      const clone = createFurniture(
        u.type,
        state.selected.position.x + 0.5,
        state.selected.position.z + 0.5,
        state.selected.rotation.y,
        {
          name: u.name,
          y: state.selected.position.y,
          scale: { x: state.selected.scale.x, y: state.selected.scale.y, z: state.selected.scale.z },
          ...(shareBinding ? furnitureBindingFields(u) : {}),
          label: labelSettings(u.label), modelHidden: !!u.modelHidden,
          openness: u.openness, running: u.running, fanSpeed: u.fanSpeed,
          rounding: u.rounding, oval: u.oval,
        }
      );
      if (clone.userData.entityId || clone.userData.metricBindings) syncFurnitureBinding(clone);
      pushUndo({ type: "addEntities", ids: [clone.userData.id] });
      selectEntity(clone);
      scheduleAutoSave();
      toast("已复制家具");
    } else if (u.kind === "wall") {
      const ep = wallEndpoints(state.selected);
      const w = createWall(ep.x1 + 0.3, ep.z1 + 0.3, ep.x2 + 0.3, ep.z2 + 0.3, {
        height: u.height,
        name: u.name,
      });
      selectEntity(w);
      scheduleAutoSave();
      toast("已复制墙体");
    }
  }

  /** Create a linear array of the selected furniture */
  function arrayDuplicate(count = 3, spacing = 0.8) {
    if (!canEditKind('furniture')) return;
    if (!state.selected || state.selected.userData.kind === "wall") {
      toast("请先选中家具", "warn");
      return;
    }
    const u = state.selected.userData;
    if (u.kind !== "furniture") {
      toast("仅支持家具阵列", "warn");
      return;
    }
    const dirX = Math.cos(state.selected.rotation.y);
    const dirZ = -Math.sin(state.selected.rotation.y);
    const ids = [];
    for (let i = 1; i < count; i++) {
      const clone = createFurniture(
        u.type,
        state.selected.position.x + dirX * spacing * i,
        state.selected.position.z + dirZ * spacing * i,
        state.selected.rotation.y,
        {
          name: u.name,
          y: state.selected.position.y,
          scale: { x: state.selected.scale.x, y: state.selected.scale.y, z: state.selected.scale.z },
          entityId: null, label: labelSettings(u.label), modelHidden: !!u.modelHidden,
          openness: u.openness, running: u.running, fanSpeed: u.fanSpeed,
          rounding: u.rounding, oval: u.oval,
        }
      );
      ids.push(clone.userData.id);
    }
    if (ids.length) pushUndo({ type: "addEntities", ids });
    scheduleAutoSave();
    toast(`已阵列复制 ${count} 个`, "success");
  }

  return {
    deleteSelected, duplicateSelected, arrayDuplicate,
  };
}
