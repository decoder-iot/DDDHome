import { $, hidePanel, openExclusivePanel } from '../ui/utils.js';
import { DEVICE_MODELS, deviceModel } from '../domain/devices/device-presentation.js';
import { deviceViews } from './views.js';
import { deviceGlyph } from '../ui/controls/device-glyphs.js';
import { canEditKind, kindEditHint } from '../editor/canvas-layers.js';
import { createGroupedCatalog } from '../ui/controls/catalog-groups.js';

export const DEVICE_CATALOG_MIME = 'application/x-smart-home-device';
export const DEVICE_CATALOG_TEXT_PREFIX = 'smart-home-device:';
export const DEVICE_CATALOG_DOMAINS = Object.freeze(['light', 'sensor', 'binary_sensor', 'switch', 'cover', 'fan', 'climate', 'media_player', 'vacuum', 'scene', 'camera']);
export const LOCAL_DEVICE_TEMPLATES = Object.freeze(DEVICE_MODELS.map(model => ({ type: model.type, name: model.name, modelId: model.id })));
let hooks = {}, catalog, selectedTemplate = null;
const presses = new Map();
const touches = new Set();
const templateCopy = template => template ? { ...template, entityId: null, source: 'local' } : null;

function deviceGroup({ groupId, groupName, id, type, name, variant, detail }) {
  const model = { type, modelId: id, name, label: variant, detail };
  return { id: groupId, name: groupName, models: [model] };
}
export function deviceCatalogGroups(category) {
  return DEVICE_MODELS.filter(model => model.category === category).map(deviceGroup);
}
export function setDeviceCatalogCategory(next) {
  if (!['lighting', 'sensors'].includes(next)) return;
  const lighting = next === 'lighting';
  catalog.show({
    id: next, title: lighting ? '灯光' : '传感器',
    groups: deviceCatalogGroups(next),
    extra: { type: lighting ? 'light' : 'sensor', name: '无模型', modelId: null },
  });
}


export function deviceThumbnail(template) {
  const el = document.createElement('span'); el.className = 'device-model-thumbnail';
  const drawing = deviceViews[deviceModel(template.modelId)?.groupId]?.thumbnail;
  if (drawing) el.innerHTML = `<svg viewBox="0 0 96 64" aria-hidden="true"><g fill="#f8fafc" stroke="#8e9fb1">${drawing}</g></svg>`;
  else {
    el.classList.add('no-model-thumbnail');
    el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path/></svg>';
    el.firstChild.firstChild.setAttribute('d', deviceGlyph(template));
  }
  return el;
}

function syncDeviceItem(row) {
  const hint = kindEditHint('device');
  row.setAttribute('aria-disabled', String(!!hint));
  row.tabIndex = hint ? -1 : 0;
  row.title = hint || '点击添加到画布中心，也可拖入画布';
  for (const button of row.querySelectorAll('button')) button.disabled = !!hint;
}

/** The appliance library also uses these rows for models and control points. */
export function createDeviceCatalogItem(template) {
  const row = document.createElement('div');
  row.className = 'device-catalog-item'; row.dataset.deviceType = template.type;
  row.dataset.modelId = template.modelId || 'none'; row.setAttribute('role', 'button');
  const copy = document.createElement('span'); copy.className = 'device-catalog-copy';
  const name = document.createElement('span'); name.className = 'device-catalog-name'; name.textContent = template.label || template.name;
  const detail = document.createElement('span'); detail.className = 'device-catalog-entity';
  detail.textContent = template.detail || '仅显示标签';
  copy.append(name, detail);
  const drag = document.createElement('button'); drag.type = 'button'; drag.className = 'device-drag-handle';
  const description = [template.name, template.detail].filter(Boolean).join(' ');
  row.dataset.description = description;
  row.setAttribute('aria-label', description);
  name.textContent = template.name.replace(/^基础白模/, '');
  drag.textContent = '↕'; drag.setAttribute('aria-label', '拖动添加' + description);
  const add = document.createElement('button'); add.type = 'button'; add.className = 'device-keyboard-place'; add.textContent = '添加';
  add.setAttribute('aria-label', '添加' + description);
  row.append(deviceThumbnail(template), copy, drag, add);
  syncDeviceItem(row);
  const place = () => {
    if (row.dataset.suppressClick === 'true' || !row.isConnected || !canEditKind('device')) return;
    selectedTemplate = templateCopy(template); hooks.onSelect?.(selectedTemplate);
    hooks.onAdd?.(templateCopy(template));
  };
  row.addEventListener('click', place);
  row.addEventListener('keydown', event => {
    if (event.target !== row || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault(); place();
  });
  row.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !canEditKind('device')) return;
    if (touches.size > 1 || (event.pointerType === 'touch' && !event.isPrimary)) { row.dataset.suppressClick = 'true'; return; }
    delete row.dataset.suppressClick;
    presses.set(event.pointerId, { row, x: event.clientX, y: event.clientY });
    if (presses.size > 1) for (const press of presses.values()) press.row.dataset.suppressClick = 'true';
    if (innerWidth < 768 && event.target.closest('.device-keyboard-place')) return;
    if (event.pointerType === 'touch' && !event.target.closest('.device-drag-handle')) return;
    hooks.onPointerDrag?.(event, templateCopy(template));
  });
  return row;
}

export function renderDeviceCatalog() {
  catalog?.render();
}
export const refreshDeviceCatalog = renderDeviceCatalog;
export function filterDeviceCatalog(type) { setDeviceCatalogCategory(type === 'light' ? 'lighting' : 'sensors'); showDeviceCatalog(); }
export function showDeviceCatalog() { renderDeviceCatalog(); openExclusivePanel('device-catalog-panel'); }
export function hideDeviceCatalog({ clearSelection = false } = {}) { hidePanel('device-catalog-panel'); if (clearSelection) clearDeviceCatalogSelection(); }
export function clearDeviceCatalogSelection() { selectedTemplate = null; }
export function getSelectedDeviceTemplate() { return templateCopy(selectedTemplate); }
export function parseDeviceCatalogDrag(event) {
  const transfer = event?.dataTransfer; if (!transfer) return null;
  const plain = transfer.getData('text/plain');
  const raw = transfer.getData(DEVICE_CATALOG_MIME) || (plain.startsWith(DEVICE_CATALOG_TEXT_PREFIX) ? plain.slice(DEVICE_CATALOG_TEXT_PREFIX.length) : '');
  try {
    const template = JSON.parse(raw);
    if (!DEVICE_CATALOG_DOMAINS.includes(template?.type) || (template.modelId && !deviceModel(template.modelId))) return null;
    return templateCopy(template);
  } catch { return null; }
}
export function initDeviceCatalog(options = {}) {
  hooks = options;
  for (const event of ['canvas-layers-change', 'floor-scene-ready', 'editor-workspace-change']) {
    document.addEventListener(event, () => document.querySelectorAll('.device-catalog-item').forEach(syncDeviceItem));
  }
  catalog = createGroupedCatalog({
    panel: $('device-catalog-panel'), list: $('device-catalog-list'), search: $('device-catalog-search'),
    preview: deviceThumbnail, createItem: createDeviceCatalogItem,
  });
  $('device-catalog-close').addEventListener('click', () => { hideDeviceCatalog(); hooks.onClose?.(); });
  document.addEventListener('pointermove', event => {
    const press = presses.get(event.pointerId);
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) press.row.dataset.suppressClick = 'true';
  }, true);
  const cancel = () => { for (const press of presses.values()) press.row.dataset.suppressClick = 'true'; presses.clear(); };
  window.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch') return;
    touches.add(event.pointerId);
    if (touches.size > 1) cancel();
  }, true);
  // A completed placement consumes pointerup at document capture. Release the
  // catalog's touch tracking first so the next drag isn't treated as multi-touch.
  window.addEventListener('pointerup', event => { presses.delete(event.pointerId); touches.delete(event.pointerId); }, true);
  window.addEventListener('pointercancel', event => { cancel(); touches.delete(event.pointerId); }, true);
  window.addEventListener('blur', () => { cancel(); touches.clear(); });
  document.addEventListener('editor-gesture-cancel', cancel);
  setDeviceCatalogCategory('lighting');
}
