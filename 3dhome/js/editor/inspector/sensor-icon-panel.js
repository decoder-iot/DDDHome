/**
 * Edit-mode icon picker for custom sensors. Choices persist as the optional
 * `sensorIcon` field and override every deviceGlyph default; unselected
 * sensors keep the existing device_class/name heuristics.
 */
import { deviceState } from '../../core/state/device-records.js';
import { editorState } from '../../core/state/editor-state.js';
import { selectionState } from '../../core/state/selection-state.js';
import { canEditKind } from '../canvas-layers.js';
import { transactDeviceOrganization } from '../../core/history/device-organization-history.js';
import { glyphs, SENSOR_ICON_CATALOG } from '../../core/glyph-paths.js';
import { defaultSensorIconKey, suggestSensorIcon } from '../../ui/controls/device-glyphs.js';

let fieldset, search, preview, grid, builtQuery = null;
const current = () => deviceState.devices.find(device => device.id === selectionState.selectedDeviceId);
const enabled = () => canEditKind('device') && !!current();
const pickable = device => ['sensor', 'binary_sensor'].includes(device?.type);

const iconSvg = key => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${glyphs[key] || ''}"/></svg>`;
const iconNames = Object.fromEntries(SENSOR_ICON_CATALOG.flatMap(section => section.icons.map(icon => [icon.key, icon.name])));

export function initSensorIconPanel() {
  fieldset = document.createElement('fieldset');
  fieldset.className = 'device-icon-fields device-config-only';
  fieldset.innerHTML = '<legend>传感器图标</legend>';
  preview = document.createElement('div');
  preview.className = 'sensor-icon-preview';
  fieldset.append(preview);
  search = document.createElement('input');
  search.type = 'search';
  search.placeholder = '搜索图标（空气、水、电、门磁…）';
  search.setAttribute('aria-label', '搜索传感器图标');
  search.autocomplete = 'off';
  fieldset.append(search);
  grid = document.createElement('div');
  grid.className = 'sensor-icon-grid';
  fieldset.append(grid);
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'sensor-icon-reset';
  reset.textContent = '恢复默认图标';
  reset.addEventListener('click', () => {
    const device = current();
    if (!device || !enabled()) return;
    transactDeviceOrganization('恢复默认传感器图标', () => { delete device.sensorIcon; });
    syncSensorIconPanel();
  });
  fieldset.append(reset);
  search.addEventListener('input', () => paintGrid(search.value.trim().toLowerCase()));
  return fieldset;
}

function paintGrid(query = '') {
  const device = current();
  const chosen = device?.sensorIcon || '';
  grid.replaceChildren(...SENSOR_ICON_CATALOG
    .map(section => [section, section.icons.filter(icon => !query
      || icon.name.toLowerCase().includes(query) || icon.key.includes(query))])
    .filter(([, icons]) => icons.length)
    .flatMap(([section, icons]) => {
      const heading = document.createElement('p');
      heading.className = 'sensor-icon-group';
      heading.textContent = section.group;
      return [heading, ...icons.map(icon => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'sensor-icon-chip';
        chip.dataset.icon = icon.key;
        chip.title = icon.name;
        chip.setAttribute('aria-pressed', String(chosen === icon.key));
        chip.innerHTML = iconSvg(icon.key);
        const label = document.createElement('span');
        label.textContent = icon.name;
        chip.append(label);
        chip.addEventListener('click', () => {
          if (!enabled()) return;
          const target = current();
          if (!target || !pickable(target)) return;
          transactDeviceOrganization('修改传感器图标', () => { target.sensorIcon = icon.key; });
          syncSensorIconPanel();
        });
        return chip;
      })];
    }));
}

export function syncSensorIconPanel() {
  if (!fieldset) return;
  const device = current();
  const pick = pickable(device);
  fieldset.hidden = !editorState.editMode || !pick;
  if (!pick) return;
  const chosen = device.sensorIcon || '';
  const suggested = defaultSensorIconKey(device) || 'sensor';
  preview.replaceChildren();
  const currentIcon = document.createElement('span');
  currentIcon.className = 'sensor-icon-current' + (chosen ? ' chosen' : '');
  currentIcon.innerHTML = iconSvg(chosen || suggested);
  const caption = document.createElement('span');
  caption.textContent = chosen
    ? `已选择：${iconNames[chosen] || chosen}`
    : suggested === 'sensor' && !suggestSensorIcon(device) ? '默认：温湿度'
      : `默认（按类型推断）：${iconNames[suggested] || '温湿度'}`;
  preview.append(currentIcon, caption);
  const query = search.value.trim().toLowerCase();
  if (builtQuery !== query || preview.dataset.chosen !== chosen) {
    builtQuery = query;
    preview.dataset.chosen = chosen;
    paintGrid(query);
  }
  fieldset.disabled = !enabled();
}
