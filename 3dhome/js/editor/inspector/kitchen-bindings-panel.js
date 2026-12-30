import { editorState } from '../../core/state/editor-state.js';
import { floorState } from '../../core/state/floor-state.js';
import { selectionState } from '../../core/state/selection-state.js';
import { canEditKind } from '../canvas-layers.js';
import { attachEntityPicker } from '../../ui/entity-picker.js';
import { bindingOwners, changeBinding } from '../../devices/entity-bindings.js';
import { kitchenBindingsOf } from '../../domain/bindings/kitchen-bindings.js';

/** One independent picker per role. Only the dishwasher's power role can control a device. */
export function createKitchenBindingsPanel(object, spec, ha) {
  const data = object.userData;
  const target = { kind: 'furniture', id: data.id };
  const bindings = kitchenBindingsOf(data);
  const enabled = () => editorState.editMode && !floorState.showAllFloors && selectionState.selected === object && canEditKind('furniture');
  const connected = () => ha.status === 'connected';
  const fieldset = document.createElement('fieldset');
  fieldset.id = 'ep-kitchen-bindings';
  fieldset.className = 'device-metric-fields';
  fieldset.tabIndex = -1;
  const legend = document.createElement('legend');
  legend.textContent = spec.name + ' · HA 绑定';
  const hint = document.createElement('p');
  hint.className = 'field-hint';
  hint.textContent = spec.id === 'dishwasher'
    ? '各项可单独绑定。预览时可控制电源，其他项只读。'
    : '各项可单独绑定，只显示传感器读数。';
  const list = document.createElement('div');
  list.className = 'metric-binding-list';
  fieldset.append(legend, hint, list);
  for (const { key, label, domains } of spec.roles) {
    const row = document.createElement('div');
    row.className = 'field metric-binding-field';
    const caption = document.createElement('label');
    caption.textContent = label;
    const select = document.createElement('select');
    select.id = 'ep-kitchen-' + key;
    select.dataset.kitchenRole = key;
    select.setAttribute('aria-label', label + '实体');
    row.append(caption, select);
    list.append(row);
    const getEntities = () => connected() ? ha.listEntities(domains) : [];
    select.add(new Option('— 未绑定 —', ''));
    for (const entity of getEntities()) {
      select.add(new Option(entity.attributes?.friendly_name || entity.entity_id, entity.entity_id));
    }
    const current = bindings[key] || '';
    if (current && ![...select.options].some(option => option.value === current)) select.add(new Option(current, current));
    select.value = current;
    select.addEventListener('change', event => {
      const id = select.value || null;
      if (!select.isConnected || !enabled() || !connected() || (id && !domains.includes(id.split('.')[0]))
        || !changeBinding(target, id, event.detail, key)) select.value = kitchenBindingsOf(data)[key] || '';
    });
    const trigger = attachEntityPicker(select, {
      compactTrigger: true, emptyLabel: key === 'power' ? '选择开关实体' : '选择传感器实体',
      isConnected: connected, isEnabled: enabled, getEntities, getState: id => ha.getState(id),
      getBindingOwners: () => bindingOwners(target),
    });
    caption.htmlFor = trigger.id;
  }
  fieldset.disabled = !enabled();
  return fieldset;
}
