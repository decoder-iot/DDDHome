import { editorState } from '../../core/state/editor-state.js';
import { floorState } from '../../core/state/floor-state.js';
import { selectionState } from '../../core/state/selection-state.js';
import { wrap, entities } from '../../renderer/scene/scene.js';
import { currentDeviceRecords } from '../../devices/device-runtime.js';
import { canEditKind, canvasLayerVisible, compactCanvas } from '../canvas-layers.js';
import { deviceGlyph } from '../../ui/controls/device-glyphs.js';
import { hasFixtureMesh, labelSettings } from '../../domain/devices/device-presentation.js';
import { beginLabelDrag } from '../transform/device-drag.js';
import { forwardSelectionPress } from '../selection/selection-frame.js';
import { startCollectionSelection } from '../collections/device-collection-create.js';
import { isFloorSceneReady } from '../../features/floors/floors.js';
import { deviceOverlayGeometry, DEVICE_PLACEHOLDER_SIZE, isEditorOverlayVisible, isPlanDeviceLayout, markerPositions } from '../../ui/labels/plan-device-layout.js';
import { MARKER_GAP, labelBox, nearestLabel } from '../../ui/labels/label-placement.js';

const markers = new Map();
const markerSize = { width: DEVICE_PLACEHOLDER_SIZE, height: DEVICE_PLACEHOLDER_SIZE };
let hooks = {}, host;

function chooseOverlapping(event) {
  const hits=[];
  for (const [id, { button }] of markers) {
    if (button.hidden || button.tabIndex<0) continue;
    const box=button.getBoundingClientRect();
    if (event.clientX>=box.left && event.clientX<=box.right && event.clientY>=box.top && event.clientY<=box.bottom) hits.push(id);
  }
  if (hits.length<2) return false;
  event.preventDefault();
  const floor=floorState.activeFloorId, box=document.createElement('dialog');
  box.className='home-dialog';
  box.id='device-candidates';
  box.setAttribute('aria-label','选择重叠设备');
  box.innerHTML='<header><h2>选择重叠设备</h2><button aria-label="关闭">×</button></header><div class="home-scroll"></div>';
  box.querySelector('button').onclick=()=>box.close();
  for (const record of currentDeviceRecords().filter(d=>hits.includes(d.id))) {
    const button=document.createElement('button');
    button.textContent=[record.room,record.name,'高度 '+Number(record.y).toFixed(2)+' m'].filter(Boolean).join(' · ');
    button.onclick=()=>{
      box.close();
      if (floorState.activeFloorId!==floor || !isFloorSceneReady() || !canEditKind(record.kind)) return;
      if (record.kind==='device') hooks.open?.(record.sourceId);
      else hooks.select?.(entities.get(record.sourceId));
    };
    box.querySelector('.home-scroll').append(button);
  }
  box.onclose=()=>box.remove();
  document.body.append(box);
  box.showModal();
  return true;
}
export function initDevicePlaceholders(options) {
  hooks = options;
  host = document.createElement('div'); host.id = 'device-placeholders'; wrap.append(host);
  host.style.setProperty('--device-placeholder-size', `${DEVICE_PLACEHOLDER_SIZE}px`);
}
export function projectDevicePlaceholders(navigating, obstacles, glide) {
  markerPositions.clear();
  if (!host) return;
  const visible = editorState.editMode && isFloorSceneReady() && canvasLayerVisible('models');
  if (host.hidden === visible) host.hidden = !visible;
  if (!visible) {
    if (markers.size) { host.replaceChildren(); markers.clear(); }
    return;
  }
  const plan = isPlanDeviceLayout();
  const records = currentDeviceRecords().filter(isEditorOverlayVisible).filter(record => {
    if (record.kind !== 'device') return record.modelHidden;
    // A hidden fixture keeps its model (bounds, height limits) and gets the
    // same clickable placeholder as a mesh-less light. Pure-light presets have
    // a modelId but no mesh, so they are placeholders in every mode.
    if (record.modelId) return !!record.modelHidden || !hasFixtureMesh(record.modelId);
    if (plan || compactCanvas() || record.type !== 'light') return true;
    // Only an explicitly hidden label needs a fallback. Collapsing a
    // collection must not put its bulbs back on the floor.
    const label = labelSettings(record.label);
    return !canvasLayerVisible('labels') || !label.visible || !(label.showName || label.showState);
  });
  const keep = new Set(records.map(record => record.id));
  for (const [id, { button }] of markers) if (!keep.has(id)) { button.remove(); markers.delete(id); }
  const viewport = wrap.getBoundingClientRect();
  // Markers take priority. Reading the positions of a later label pass here
  // would make a label and its own marker move each other on alternate frames.
  const avoid = editorState.currentTool === 'select';
  const hold = navigating || document.body.classList.contains('device-dragging');
  const blocked = avoid && !hold ? obstacles.slice() : null;
  const limit = viewport.width <= 1100 ? 104 : 60;
  for (const record of records) {
    const editable = canEditKind(record.kind) && editorState.currentTool === 'select';
    let marker = markers.get(record.id);
    if (!marker) {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'device-placeholder';
      button.dataset.id = record.id;
      button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path/></svg><span class="marker-caption" aria-hidden="true"></span>';
      button.addEventListener('pointerdown', event => {
        if (event.button !== 0 || !canEditKind(record.kind) || editorState.currentTool !== 'select') return;
        if (event.pointerType === 'touch' && !event.isPrimary) return;
        event.stopPropagation();
        const current = currentDeviceRecords().find(item => item.id === record.id);
        if (!current) return;
        const selected = current.kind === 'device'
          ? selectionState.selectedDeviceId === current.sourceId : selectionState.selected === entities.get(current.sourceId);
        if (!selected || event.shiftKey) {
          return forwardSelectionPress(event, release => {
            if (!canEditKind(current.kind) || chooseOverlapping(release)) return;
            if (current.kind === 'device' && release.shiftKey) return startCollectionSelection(current.sourceId);
            button.click();
          });
        }
        // The overlap chooser has already resolved which item to move.
        // Reopening it on the next press would make stacked items immovable.
        if (current.kind === 'device') {
          selectionState.selectionSource = 'model';
          beginLabelDrag(event, { kind: 'device', id: current.sourceId });
        } else {
          event.preventDefault(); hooks.dragFurniture?.(event, entities.get(current.sourceId));
          button.setPointerCapture?.(event.pointerId);
        }
      });
      button.addEventListener('click', event => {
        event.stopPropagation();
        if (document.querySelector('#device-candidates[open]')) return;
        if (!canEditKind(record.kind) || editorState.currentTool !== 'select' || (event.detail && button.dataset.suppressClick === 'true')) return;
        if (record.kind === 'device') hooks.open?.(record.sourceId);
        else hooks.select?.(entities.get(record.sourceId));
      });
      marker = { button, caption: button.lastElementChild };
      host.append(button); markers.set(record.id, marker);
    }
    const { button } = marker;
    const hiddenFixture = !!record.modelId && !!record.modelHidden;
    // A hidden fixture uses the full marker (not the small mesh-less dot) so a
    // lamp that still emits light stays discoverable while editing.
    const dot = !plan && record.kind === 'device' && record.type === 'light' && !hiddenFixture;
    button.classList.toggle('light-dot', dot);
    const geometry = deviceOverlayGeometry(record, viewport);
    if (button.hidden !== !geometry) button.hidden = !geometry;
    if (geometry) {
      const origin = geometry.center;
      let pt = origin;
      if (dot) {
        // A small fallback is the actual landing point, not an offset badge.
        // Resolve exact overlaps with the device chooser on press.
        blocked?.push(labelBox(origin, markerSize));
      } else if (hold && marker.offset) {
        pt = { x: origin.x + marker.offset.x, y: origin.y + marker.offset.y };
      } else if (blocked) {
        pt = nearestLabel(origin, markerSize, viewport, blocked, limit, MARKER_GAP)
          || nearestLabel(origin, markerSize, viewport, blocked, 136, MARKER_GAP) || origin;
        blocked.push(labelBox(pt, markerSize));
      }
      const visual = dot ? origin : glide.at(button, origin, pt);
      markerPositions.set(record.id, { ...pt, visual });
      if (visual.x !== marker.center?.x) button.style.left = visual.x + 'px';
      if (visual.y !== marker.center?.y) button.style.top = visual.y + 'px';
      marker.center = visual;
      if (!hold) marker.offset = { x: pt.x - origin.x, y: pt.y - origin.y };
      const dx = origin.x - visual.x, dy = origin.y - visual.y;
      button.style.setProperty('--leader-length', Math.hypot(dx, dy) + 'px');
      button.style.setProperty('--leader-angle', Math.atan2(dy, dx) + 'rad');
    } else marker.center = null;
    button.style.pointerEvents = editable ? 'auto' : 'none';
    if (button.tabIndex !== (editable ? 0 : -1)) button.tabIndex = editable ? 0 : -1;
    const icon = deviceGlyph(record);
    const path = button.firstChild.firstChild;
    if (path.getAttribute('d') !== icon) path.setAttribute('d', icon);
    const info = record.kind === 'device' ? hooks.deviceInfo?.(record) ?? record : hooks.furnitureInfo?.(record.object);
    // Folded members still identify themselves on hover/focus. Ordinary
    // captions live in the label layer, not beside the floor marker.
    const memberName = record.collectionId && !selectionState.expandedCollectionId && canvasLayerVisible('labels')
      && record.label?.visible !== false && record.label?.showName !== false
      ? info?.name || record.name : '';
    if (marker.caption.textContent !== memberName) marker.caption.textContent = memberName;
    const kindNote = record.modelHidden ? '模型已隐藏' : !record.modelId ? '无模型' : '仅光效';
    const title = `${info?.name || record.name} · ${kindNote} · 安装高度 ${Number(record.y).toFixed(2)}m`;
    if (button.title !== title) {
      button.title = title;
      button.setAttribute('aria-label', title);
    }
    button.classList.toggle('lit', !!info?.on && info.value !== '离线');
    button.classList.toggle('offline', info?.value === '离线');
    button.classList.toggle('selected', selectionState.selectedDeviceId === record.sourceId || selectionState.selected?.userData.id === record.sourceId);
    if (button.dataset.deviceType !== record.type) button.dataset.deviceType = record.type;
  }
}
