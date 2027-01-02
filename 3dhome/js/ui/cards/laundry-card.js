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

// Read-only dual-drum view with optional direct power buttons for bound
// switch/input_boolean entities. Parameter writing is handled in a later stage.
export function createLaundryCard(panel, ha, isCurrent) {
  const pending = new Set();
  let active;

  function livePower(card, drum, id) {
    const { obj, floor } = card;
    if (active !== card || !id || !isCurrent(obj) || state.activeFloorId !== floor ||
        state.editMode || state.showAllFloors || state.suppressHaWrite || !ha.ready || ha.status !== 'connected' ||
        laundryBindingsOf(obj.userData)[drum + '.power'] !== id) return null;
    const entity = ha.getState(id);
    return entity?.entity_id === id && ['on', 'off'].includes(entity.state) ? entity.state : null;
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

  function clear() {
    if (!active) return;
    active.root.remove();
    active = null;
    panel.querySelector('.card-layout')?.removeAttribute('hidden');
  }

  function mount(obj, view, powerIds) {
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
    const card = { root, obj, kind: view.spec.id, floor: state.activeFloorId, powerIds,
      summary: root.querySelector('.laundry-summary strong'), source: root.querySelector('.laundry-source'),
      drums: {}, powers: {} };
    const container = root.querySelector('.laundry-drums');
    for (const drum of DRUMS) {
      const section = document.createElement('div');
      section.className = 'laundry-drum';
      section.dataset.laundryDrum = drum;
      section.innerHTML = `<div class="laundry-drum-head"><strong></strong><span class="laundry-drum-summary"></span><span class="laundry-drum-source muted"></span></div><div class="laundry-drum-rows"></div>`;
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
    if (active?.obj !== obj || active.kind !== view.spec.id ||
        JSON.stringify(active.powerIds) !== JSON.stringify(powerIds)) mount(obj, view, powerIds);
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
  }

  return { render, clear };
}
