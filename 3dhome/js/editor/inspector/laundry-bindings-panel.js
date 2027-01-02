/**
 * Edit-mode binding editor for the dual-drum laundry models. Each drum role
 * gets its own HA entity picker, ordered with local writable domains first;
 * batch control is opt-in and off by default.
 */
import { editorState } from '../../core/state/editor-state.js';
import { floorState } from '../../core/state/floor-state.js';
import { selectionState } from '../../core/state/selection-state.js';
import { canEditKind } from '../canvas-layers.js';
import { attachEntityPicker } from '../../ui/entity-picker.js';
import { bindingOwners, changeBinding, setLaundryBatchControl } from '../../devices/entity-bindings.js';
import { DRUMS, DRUM_LABELS, LAUNDRY_SOURCES, laundryBindingsOf, sourceOf } from '../../domain/bindings/laundry-bindings.js';

function sortedEntities(entities, domains) {
  const rank = domains;
  return [...entities].sort((a, b) => {
    const da = rank.indexOf(a.entity_id.split('.')[0]);
    const db = rank.indexOf(b.entity_id.split('.')[0]);
    return (da < 0 ? rank.length : da) - (db < 0 ? rank.length : db)
      || a.entity_id.localeCompare(b.entity_id);
  });
}

/** All roles are explicit; no classic entityId is derived from these bindings. */
export function createLaundryBindingsPanel(object, spec, ha) {
  const data = object.userData;
  const target = { kind: 'furniture', id: data.id };
  const enabled = () => editorState.editMode && !floorState.showAllFloors
    && selectionState.selected === object && canEditKind('furniture');
  const connected = () => ha.status === 'connected';
  const fieldset = document.createElement('fieldset');
  fieldset.id = 'ep-laundry-bindings';
  fieldset.className = 'device-metric-fields';
  fieldset.tabIndex = -1;
  const legend = document.createElement('legend');
  legend.textContent = spec.name + ' · 双筒 HA 绑定';
  const hint = document.createElement('p');
  hint.className = 'field-hint';
  hint.textContent = '本地 LAN（midea_smart_home）为主控制，midea_ac_lan 本地只读补累计水电，云仅补门、故障与桶内水温/洗衣液存量/月年水电；候选按本地优先排序。';
  fieldset.append(legend, hint);

  const batchRow = document.createElement('div');
  batchRow.className = 'field laundry-batch-field';
  const batchLabel = document.createElement('label');
  batchLabel.htmlFor = 'ep-laundry-batch-control';
  batchLabel.textContent = '参与批控（默认关闭）';
  const batch = document.createElement('input');
  batch.type = 'checkbox';
  batch.id = 'ep-laundry-batch-control';
  batch.checked = !!data.batchControl;
  const batchHint = document.createElement('p');
  batchHint.className = 'field-hint';
  batchHint.textContent = '仅显式开启且已绑定开关/输入布尔电源时纳入房间、合集与场景批控；关闭时本记录已绑定电源在整层受保护。';
  batchRow.append(batchLabel, batch, batchHint);
  batch.addEventListener('change', () => {
    if (!enabled() || !setLaundryBatchControl(data.id, batch.checked)) batch.checked = !!data.batchControl;
  });
  fieldset.append(batchRow);

  for (const drum of DRUMS) {
    const group = document.createElement('details');
    group.className = 'laundry-drum';
    group.dataset.drum = drum;
    group.open = true;
    const summary = document.createElement('summary');
    summary.textContent = DRUM_LABELS[drum] + '（' + (drum === 'upper' ? '烘干 dc' : '洗涤 db') + '）';
    group.append(summary);
    const list = document.createElement('div');
    list.className = 'metric-binding-list';
    group.append(list);
    fieldset.append(group);

    for (const role of spec.roles.filter(item => item.drum === drum)) {
      const row = document.createElement('div');
      row.className = 'field metric-binding-field laundry-role-field';
      const caption = document.createElement('label');
      caption.textContent = role.label;
      const select = document.createElement('select');
      select.id = 'ep-laundry-' + drum + '-' + role.shortKey;
      select.dataset.laundryRole = role.key;
      select.dataset.laundryDomains = role.domains.join(' ');
      select.setAttribute('aria-label', role.fullLabel + '实体');
      const sourceTag = document.createElement('span');
      sourceTag.className = 'laundry-source-label';
      row.append(caption, select, sourceTag);
      list.append(row);

      const getEntities = () => connected() ? sortedEntities(ha.listEntities(role.domains), role.domains) : [];
      select.add(new Option('— 未绑定 —', ''));
      for (const entity of getEntities()) {
        select.add(new Option(`${entity.attributes?.friendly_name || entity.entity_id} (${entity.entity_id})`, entity.entity_id));
      }
      const syncSource = () => {
        const id = select.value || null;
        const source = id ? sourceOf(role, id) : role.source;
        const label = LAUNDRY_SOURCES[source] || '未绑定';
        sourceTag.textContent = label;
        row.dataset.laundrySource = label;
      };
      const current = laundryBindingsOf(data)[role.key] || '';
      if (current && ![...select.options].some(option => option.value === current)) {
        select.add(new Option(current, current));
      }
      select.value = current;
      syncSource();
      select.addEventListener('change', event => {
        syncSource();
        const id = select.value || null;
        if (!select.isConnected || !enabled() || !connected() || (id && !role.domains.includes(id.split('.')[0]))
          || !changeBinding(target, id, event.detail, role.key)) {
          select.value = laundryBindingsOf(data)[role.key] || '';
          syncSource();
        }
      });
      const trigger = attachEntityPicker(select, {
        compactTrigger: true,
        emptyLabel: role.domains.includes('switch') ? '选择开关实体'
          : role.domains.includes('select') ? '选择枚举实体' : '选择传感器实体',
        isConnected: connected, isEnabled: enabled, getEntities, getState: id => ha.getState(id),
        getBindingOwners: () => bindingOwners(target),
      });
      caption.htmlFor = trigger.id;
    }
  }
  fieldset.disabled = !enabled();
  return fieldset;
}
