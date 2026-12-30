import { state } from '../../core/state/state.js';
import { kitchenPowerId } from '../../domain/bindings/kitchen-bindings.js';
import { toast } from '../utils.js';

const drawings = {
  steamOven: `
    <rect x="11" y="21" width="122" height="94" rx="8" fill="#dbe4ea"/>
    <rect x="14" y="24" width="116" height="21" rx="5" fill="#f8fbff"/>
    <g fill="#b2c1ce" stroke="#8998aa" stroke-width="1.5">
      <circle cx="32" cy="34" r="6"/><circle cx="112" cy="34" r="6"/>
    </g>
    <rect x="52" y="28" width="40" height="12" rx="3" fill="#34434e"/>
    <rect x="61" y="33" width="22" height="2" rx="1" fill="currentColor"/>
    <rect x="20" y="58" width="104" height="49" rx="5" fill="#394c5a"/>
    <path d="M25 101V64H119L82 101Z" fill="#fff" opacity=".08"/>
    <path d="M32 93H112M39 94L44 99H100L105 94" fill="none" stroke="#bbceda" stroke-width="2"/>
    <path d="M58 86C65 78 51 77 58 69M72 86C79 78 65 77 72 69M86 86C93 78 79 77 86 69"
      fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
    <rect x="20" y="49" width="104" height="6" rx="3" fill="#fff"/>`,
  dishwasher: `
    <rect x="32" y="111" width="80" height="13" rx="3" fill="#9cabb8"/>
    <rect x="26" y="11" width="92" height="106" rx="6" fill="#dbe4ea"/>
    <rect x="28" y="33" width="88" height="82" rx="4" fill="#f4f8fc"/>
    <path d="M28 31H116" stroke="#98a9b8" stroke-width="2"/>
    <rect x="52" y="18" width="37" height="8" rx="4" fill="#8293a1"/>
    <rect x="95" y="17" width="17" height="9" rx="2" fill="#394c5a"/>
    <rect x="99" y="20" width="9" height="3" rx="1" fill="currentColor"/>
    <g fill="#91a0ad"><circle cx="34" cy="22" r="2"/><circle cx="41" cy="22" r="2"/></g>
    <path d="M72 52C66 60 56 71 56 79A16 16 0 0 0 88 79C88 71 78 60 72 52Z"
      fill="currentColor" stroke="#7696a1" stroke-width="1.5"/>
    <path d="M62 79Q62 87 70 89" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`,
};

// Keep requests keyed by the actual switch, even if the card is closed and
// reopened on another model sharing that switch. HA alone confirms the state.
export function createKitchenCard(panel, ha, isCurrent) {
  const pending = new Set();
  let active;

  function livePower(card) {
    const { obj, powerId, floor } = card;
    if (active !== card || !powerId || !isCurrent(obj) || state.activeFloorId !== floor ||
        state.editMode || state.showAllFloors || state.suppressHaWrite || !ha.ready || ha.status !== 'connected' ||
        kitchenPowerId(obj.userData) !== powerId) return null;
    const entity = ha.getState(powerId);
    return entity?.entity_id === powerId && ['on', 'off'].includes(entity.state) ? entity.state : null;
  }

  function syncPower(card) {
    if (!card?.button) return;
    const { button, powerId } = card;
    const busy = pending.has(powerId);
    card.displayed = livePower(card);
    button.disabled = !card.displayed || busy;
    button.setAttribute('aria-pressed', String(card.displayed === 'on'));
    button.setAttribute('aria-busy', String(busy));
    button.textContent = busy ? '正在发送…' : !card.displayed ? '电源不可用' : card.displayed === 'on' ? '关闭电源' : '开启电源';
  }

  async function togglePower(card) {
    const { powerId, displayed, button } = card;
    const valid = () => button.closest('#device-card-dialog[open]') && !panel.classList.contains('hidden') &&
      displayed && livePower(card) === displayed;
    if (button.disabled || pending.has(powerId) || !valid()) return;
    pending.add(powerId);
    syncPower(card);
    try {
      // A click may close the host or switch floors before it has bubbled.
      await Promise.resolve();
      if (valid()) await ha.callService('switch', displayed === 'on' ? 'turn_off' : 'turn_on', {}, { entity_id: powerId });
    } catch {
      if (valid()) toast('洗碗机电源操作失败，请重试', 'warn');
    } finally {
      pending.delete(powerId);
      if (active?.powerId === powerId) syncPower(active);
    }
  }

  function clear() {
    if (!active) return;
    active.root.remove();
    active = null;
    panel.querySelector('.card-layout')?.removeAttribute('hidden');
  }

  function mount(obj, view, powerId) {
    clear();
    // The classic card moves the original cover/fan/climate inputs into
    // its layout lazily. Preserve their DOM and event handlers either way.
    for (const node of panel.querySelectorAll('.card-layout, #furniture-cover-controls, #furniture-fan-controls, #furniture-climate-controls')) {
      node.hidden = true;
    }
    const root = document.createElement('section');
    root.className = 'kitchen-card';
    root.innerHTML = `
      <div class="kitchen-visual">
        <svg aria-hidden="true" viewBox="0 0 144 136">${drawings[view.spec.id]}</svg>
        <div class="kitchen-summary"><strong></strong></div>
      </div>
      <div class="card-metric-meta"></div>`;
    const summary = root.querySelector('.kitchen-summary');
    const card = { root, obj, kind: view.spec.id, powerId, floor: state.activeFloorId, summary: summary.firstElementChild };
    if (powerId) {
      const button = document.createElement('button');
      button.id = 'kitchen-power';
      button.type = 'button';
      button.addEventListener('click', () => togglePower(card));
      summary.append(button);
      card.button = button;
    }
    const list = root.querySelector('.card-metric-meta');
    card.readings = view.rows.map(row => {
      const line = document.createElement('div');
      line.className = 'card-meter-row';
      line.dataset.kitchenReading = row.key;
      line.innerHTML = '<span></span><strong></strong>';
      line.firstElementChild.textContent = row.label;
      list.append(line);
      return line;
    });
    const body = panel.querySelector('.panel-body');
    body.append(root);
    body.scrollTop = 0;
    active = card;
  }

  function render(obj, view) {
    const powerId = kitchenPowerId(obj.userData);
    if (active?.obj !== obj || active.kind !== view.spec.id || active.powerId !== powerId) mount(obj, view, powerId);
    Object.assign(panel.dataset, {
      cardKind: view.spec.id, cardType: 'kitchen', cardId: obj.userData.id, cardEntity: powerId || '',
      energized: view.on, available: view.online, connection: !view.bound ? 'unbound' : view.online ? 'online' : 'offline',
    });
    active.summary.textContent = view.summary;
    view.rows.forEach((row, i) => {
      const line = active.readings[i];
      line.lastElementChild.textContent = row.text;
      line.classList.toggle('muted', !row.available);
      line.classList.toggle('warn', row.active && (row.key === 'waterShortage' || row.key === 'door'));
    });
    syncPower(active);
  }

  return { render, clear };
}
