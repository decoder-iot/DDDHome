import { state } from '../../core/state/state.js';
import { DRUMS, DRUM_LABELS, laundryBindingsOf } from '../../domain/bindings/laundry-bindings.js';
import { toast } from '../utils.js';

const drawing = `
  <rect x="32" y="8" width="80" height="120" rx="7" fill="#dbe4ea"/>
  <rect x="36" y="12" width="72" height="54" rx="5" fill="#f4f8fc"/>
  <rect x="36" y="70" width="72" height="54" rx="5" fill="#f4f8fc"/>
  <rect x="46" y="17" width="34" height="8" rx="4" fill="#8293a1"/>
  <rect x="46" y="75" width="34" height="8" rx="4" fill="#8293a1"/>
  <circle cx="98" cy="21" r="3" fill="currentColor"/>
  <circle cx="98" cy="79" r="3" fill="currentColor"/>
  <circle cx="72" cy="47" r="15" fill="#394c5a" stroke="#9db0c0" stroke-width="2"/>
  <circle cx="72" cy="105" r="15" fill="#394c5a" stroke="#9db0c0" stroke-width="2"/>
  <path d="M59 47A13 13 0 0 1 85 47" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
  <path d="M59 105A13 13 0 0 1 85 105" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
  <circle cx="72" cy="47" r="7" fill="#fff" opacity=".14"/>
  <circle cx="72" cy="105" r="7" fill="#fff" opacity=".14"/>
  <rect x="36" y="66" width="72" height="3" fill="#9cabb8"/>`;

const powerDomains = ['switch', 'input_boolean'];
const paramDomains = ['select', 'lock'];

function optionsOf(ha, id) {
  const options = ha.getState(id)?.attributes?.options;
  return Array.isArray(options) && options.every(o => typeof o === 'string') ? options : [];
}

function paramSpecs(view) {
  return view.rows.filter(row => row.writable && row.entityId &&
    paramDomains.includes(row.entityId.split('.')[0]));
}

// Dual-drum view with direct power buttons and select/lock parameter controls
// for bound local-writable entities. All readings stay runtime-only.
export function createLaundryCard(panel, ha, isCurrent) {
  const pending = new Set();
  let active;

  function liveState(card, drum, key, id) {
    const { obj, floor } = card;
    if (active !== card || !id || !isCurrent(obj) || state.activeFloorId !== floor ||
        state.editMode || state.showAllFloors || state.suppressHaWrite || !ha.ready || ha.status !== 'connected' ||
        laundryBindingsOf(obj.userData)[drum + '.' + key] !== id) return null;
    const entity = ha.getState(id);
    return entity?.entity_id === id ? String(entity.state ?? '') : null;
  }

  function livePower(card, drum, id) {
    const live = liveState(card, drum, 'power', id);
    return live === 'on' || live === 'off' ? live : null;
  }

  function canWrite(card, entry) {
    return !!entry.node.closest('#device-card-dialog[open]') && !panel.classList.contains('hidden') &&
      liveState(card, entry.drum, entry.key.split('.')[1], entry.id) !== null;
  }

  function syncPower(card, drum) {
    const entry = card.powers[drum];
    if (!entry) return;
    const { button, id } = entry;
    const busy = pending.has(id);
    const live = livePower(card, drum, id);
    entry.displayed = live;
    button.disabled = !live || busy;
    button.setAttribute('aria-pressed', String(live === 'on'));
    button.setAttribute('aria-busy', String(busy));
    button.textContent = busy ? '正在发送…' : !live ? '电源不可用' : live === 'on' ? '关闭电源' : '开启电源';
  }

  async function togglePower(card, drum) {
    const entry = card.powers[drum];
    if (!entry) return;
    const { id, displayed, button } = entry;
    const valid = () => button.closest('#device-card-dialog[open]') && !panel.classList.contains('hidden') &&
      displayed && livePower(card, drum, id) === displayed;
    if (button.disabled || pending.has(id) || !valid()) return;
    pending.add(id);
    syncPower(card, drum);
    try {
      await Promise.resolve();
      if (valid()) await ha.callService(id.split('.')[0], displayed === 'on' ? 'turn_off' : 'turn_on', {}, { entity_id: id });
    } catch {
      if (valid()) toast('洗衣机电源操作失败，请重试', 'warn');
    } finally {
      pending.delete(id);
      if (active === card) syncPower(card, drum);
    }
  }

  function syncParams(card) {
    for (const entry of Object.values(card.params)) {
      const { node, id } = entry;
      const live = liveState(card, entry.drum, entry.key.split('.')[1], id);
      const busy = pending.has(id);
      if (entry.kind === 'select') {
        const options = optionsOf(ha, id);
        const usable = live !== null && options.includes(live);
        entry.displayed = usable ? live : null;
        node.disabled = !usable || busy;
        node.setAttribute('aria-busy', String(busy));
        if (usable && node.value !== live) node.value = live;
      } else {
        const usable = live === 'locked' || live === 'unlocked';
        entry.displayed = usable ? live : null;
        node.disabled = !usable || busy;
        node.setAttribute('aria-busy', String(busy));
        node.textContent = busy ? '正在发送…' : !usable ? '童锁不可用'
          : live === 'locked' ? '解除童锁' : '锁定童锁';
      }
    }
  }

  async function setSelect(card, entry, option) {
    const { id, node, displayed } = entry;
    if (node.disabled || pending.has(id) || !canWrite(card, entry)) return;
    if (typeof option !== 'string' || option === displayed || !optionsOf(ha, id).includes(option)) return;
    pending.add(id);
    syncParams(card);
    try {
      await Promise.resolve();
      if (canWrite(card, entry)) await ha.callService('select', 'select_option', { option }, { entity_id: id });
    } catch {
      if (canWrite(card, entry)) toast('洗衣机参数操作失败，请重试', 'warn');
    } finally {
      pending.delete(id);
      if (active === card) syncParams(card);
    }
  }

  async function toggleLock(card, entry) {
    const { id, node, displayed } = entry;
    if (node.disabled || pending.has(id) || !canWrite(card, entry) ||
        !['locked', 'unlocked'].includes(displayed)) return;
    pending.add(id);
    syncParams(card);
    try {
      await Promise.resolve();
      if (canWrite(card, entry)) await ha.callService('lock', displayed === 'locked' ? 'unlock' : 'lock', {}, { entity_id: id });
    } catch {
      if (canWrite(card, entry)) toast('洗衣机童锁操作失败，请重试', 'warn');
    } finally {
      pending.delete(id);
      if (active === card) syncParams(card);
    }
  }

  function clear() {
    if (!active) return;
    active.root.remove();
    active = null;
    panel.querySelector('.card-layout')?.removeAttribute('hidden');
  }

  function mount(obj, view, powerIds, paramSignature) {
    clear();
    // The classic card moves the original cover/fan/climate inputs into its
    // layout lazily. Preserve their DOM and event handlers either way.
    for (const node of panel.querySelectorAll('.card-layout, #furniture-cover-controls, #furniture-fan-controls, #furniture-climate-controls')) {
      node.hidden = true;
    }
    const root = document.createElement('section');
    root.className = 'laundry-card';
    root.innerHTML = `
      <div class="laundry-visual">
        <svg aria-hidden="true" viewBox="0 0 144 136">${drawing}</svg>
        <div class="laundry-summary"><strong></strong><span class="laundry-source muted"></span></div>
      </div>
      <div class="laundry-drums"></div>`;
    const card = { root, obj, kind: view.spec.id, floor: state.activeFloorId, powerIds, paramSignature,
      summary: root.querySelector('.laundry-summary strong'), source: root.querySelector('.laundry-source'),
      drums: {}, powers: {}, params: {} };
    const container = root.querySelector('.laundry-drums');
    for (const drum of DRUMS) {
      const section = document.createElement('div');
      section.className = 'laundry-drum';
      section.dataset.laundryDrum = drum;
      section.innerHTML = `<div class="laundry-drum-head"><strong></strong><span class="laundry-drum-summary"></span><span class="laundry-drum-source muted"></span></div><div class="laundry-drum-rows"></div><div class="laundry-drum-params"></div>`;
      section.querySelector('strong').textContent = DRUM_LABELS[drum];
      const head = section.querySelector('.laundry-drum-head');
      const id = powerIds[drum];
      if (id) {
        const button = document.createElement('button');
        button.id = 'laundry-power-' + drum;
        button.type = 'button';
        button.addEventListener('click', () => togglePower(card, drum));
        head.append(button);
        card.powers[drum] = { button, id, displayed: null };
      }
      const params = section.querySelector('.laundry-drum-params');
      for (const row of paramSpecs(view).filter(item => item.drum === drum)) {
        const entityId = row.entityId, kind = entityId.split('.')[0];
        const options = kind === 'select' ? optionsOf(ha, entityId) : null;
        if (kind === 'select' && !options.length) continue;
        const wrap = document.createElement('div');
        wrap.className = 'laundry-param';
        const label = document.createElement('label');
        label.textContent = row.fullLabel;
        let node;
        if (kind === 'select') {
          node = document.createElement('select');
          node.id = 'laundry-param-' + drum + '-' + row.shortKey;
          for (const option of options) {
            const item = document.createElement('option');
            item.value = option;
            item.textContent = option;
            node.append(item);
          }
          node.addEventListener('change', () => setSelect(card, card.params[row.key], node.value));
        } else {
          node = document.createElement('button');
          node.type = 'button';
          node.id = 'laundry-lock-' + drum;
          node.addEventListener('click', () => toggleLock(card, card.params[row.key]));
        }
        node.dataset.laundryParam = row.key;
        wrap.append(label, node);
        params.append(wrap);
        card.params[row.key] = { kind, node, drum, key: row.key, id: entityId, displayed: null };
      }
      const list = section.querySelector('.laundry-drum-rows');
      const rows = view.drums[drum].rows.map(row => {
        const line = document.createElement('div');
        line.className = 'card-meter-row';
        line.dataset.laundryReading = row.key;
        line.innerHTML = '<span></span><strong></strong>';
        line.firstElementChild.textContent = row.label;
        list.append(line);
        return line;
      });
      container.append(section);
      card.drums[drum] = { rows, summary: section.querySelector('.laundry-drum-summary'),
        source: section.querySelector('.laundry-drum-source') };
    }
    panel.querySelector('.panel-body').append(root);
    panel.querySelector('.panel-body').scrollTop = 0;
    active = card;
  }

  function render(obj, view) {
    const bindings = laundryBindingsOf(obj.userData);
    const powerIds = Object.fromEntries(DRUMS.map(drum => {
      const id = bindings[drum + '.power'];
      return [drum, id && powerDomains.includes(id.split('.')[0]) ? id : null];
    }));
    const paramSignature = JSON.stringify(paramSpecs(view)
      .map(row => [row.key, row.entityId, optionsOf(ha, row.entityId)]));
    if (active?.obj !== obj || active.kind !== view.spec.id ||
        JSON.stringify(active.powerIds) !== JSON.stringify(powerIds) ||
        active.paramSignature !== paramSignature) mount(obj, view, powerIds, paramSignature);
    Object.assign(panel.dataset, {
      cardKind: 'laundry', cardType: 'laundry', cardId: obj.userData.id,
      cardEntity: Object.values(powerIds).filter(Boolean).join(','),
      energized: view.on, available: view.online,
      connection: !view.bound ? 'unbound' : view.online ? 'online' : 'offline',
      batchControl: String(obj.userData.batchControl === true),
    });
    active.summary.textContent = view.summary;
    active.source.textContent = view.sourceHint;
    for (const drum of DRUMS) {
      const drumView = view.drums[drum];
      const section = active.drums[drum];
      section.summary.textContent = drumView.summary;
      section.source.textContent = drumView.sourceHint;
      drumView.rows.forEach((row, i) => {
        const line = section.rows[i];
        line.lastElementChild.textContent = row.text;
        line.classList.toggle('muted', !row.available);
        line.classList.toggle('warn', row.active && (row.shortKey === 'errorCode' || row.shortKey === 'door'));
      });
      if (active.powers[drum]) syncPower(active, drum);
    }
    syncParams(active);
  }

  return { render, clear };
}
