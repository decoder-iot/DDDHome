import { deviceState } from '../../core/state/device-records.js';
import { editorState } from '../../core/state/editor-state.js';
import { selectionState } from '../../core/state/selection-state.js';
import { canEditKind } from '../canvas-layers.js';
import { isFloorSceneReady } from '../../features/floors/floors.js';
import { transactDeviceOrganization } from '../../core/history/device-organization-history.js';

export function canMoveCollection(id) {
  return id && selectionState.selectedCollectionId === id && editorState.currentTool === 'select'
    && isFloorSceneReady() && canEditKind('collection') && !document.body.classList.contains('collection-picking');
}

// A collection is an independent label anchor, not a transform of its members.
export function moveCollectionLabel(id, { x, z }, action = '移动合集标签') {
  if (!canMoveCollection(id) || !Number.isFinite(x) || !Number.isFinite(z)) return;
  const group = deviceState.deviceCollections.find(item => item.id === id);
  if (!group || (group.x === x && group.z === z)) return;
  transactDeviceOrganization(action, () => { group.x = x; group.z = z; });
}

export function initCollectionPosition() {
  const row = document.getElementById('collection-position');
  row.innerHTML = `<p class="field-hint">选中合集后，拖动画布上的合集标签即可移动，设备位置不变。</p>
    <button type="button" class="btn" id="collection-recenter">恢复成员中心</button>`;
  row.querySelector('button').addEventListener('click', () => {
    const id = selectionState.selectedCollectionId;
    if (!canMoveCollection(id)) return;
    const members = deviceState.devices.filter(device => device.collectionId === id);
    if (!members.length) return;
    const mean = axis => members.reduce((sum, device) => sum + (Number(device[axis]) || 0), 0) / members.length;
    moveCollectionLabel(id, { x: mean('x'), z: mean('z') }, '恢复合集标签到成员中心');
  });
}
