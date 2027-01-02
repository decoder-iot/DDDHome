import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { chromium } from 'playwright';
import WebSocket, { WebSocketServer } from 'ws';
import { testApplication } from './server-test-helpers.mjs';

const token = 'fixture-supervisor-only';
const prefix = '/api/hassio_ingress/test-session/';
const ingress = { addonIngress: true, peerAddress: () => '172.30.32.2' };

async function fixture(t) {
  const core = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await once(core, 'listening');
  t.after(() => {
    for (const socket of core.clients) socket.terminate();
    core.close();
  });
  const calls = [];
  const entities = [
    ...['a', 'b', 'c'].map(key => ({ entity_id: 'light.' + key, state: 'off', attributes: { supported_color_modes: ['onoff'] } })),
    { entity_id: 'sensor.t', state: '23', attributes: { device_class: 'temperature', unit_of_measurement: '°C' } },
    { entity_id: 'sensor.rh', state: '48', attributes: { device_class: 'humidity', unit_of_measurement: '%' } },
    { entity_id: 'switch.plug', state: 'off', attributes: {} },
    { entity_id: 'fan.purifier', state: 'off', attributes: { percentage_step: 33.333333333333336 } },
    { entity_id: 'select.wash_program', state: 'cotton', attributes: { options: ['cotton', 'quick', 'spin'] } },
    { entity_id: 'lock.wash_child_lock', state: 'unlocked', attributes: {} },
  ];
  let connections = 0, update, updateEntity;
  core.on('connection', socket => {
    const send = message => socket.send(JSON.stringify(message));
    send({ type: 'auth_required' });
    socket.on('message', raw => {
      const msg = JSON.parse(raw);
      if (msg.type === 'auth') {
        if (msg.access_token !== token) return send({ type: 'auth_invalid', message: 'bad test authentication' });
        connections++;
        return send({ type: 'auth_ok', ha_version: 'test' });
      }
      calls.push(msg);
      let result = null;
      if (msg.type === 'auth/current_user') result = { id: 'private-test-user' };
      if (msg.type === 'get_states') result = entities;
      if (msg.type === 'subscribe_events') {
        updateEntity = (id, value, attributes) => {
          const entity = entities.find(e => e.entity_id === id);
          entity.state = value;
          if (attributes) entity.attributes = attributes;
          send({ id: msg.id, type: 'event', event: { event_type: 'state_changed', data: { entity_id: id, new_state: entity } } });
        };
        update = (id, value) => updateEntity(id, value);
      }
      if (msg.type === 'call_service' && ['turn_on', 'turn_off'].includes(msg.service)) {
        update?.(msg.target.entity_id, msg.service === 'turn_on' ? 'on' : 'off');
      }
      send({ id: msg.id, type: 'result', success: true, result });
    });
  });
  const app = await testApplication(t, { ...ingress, supervisorToken: token, connectCore(url) {
    assert.equal(url, 'ws://supervisor/core/websocket');
    return new WebSocket('ws://127.0.0.1:' + core.address().port);
  } });
  return { ...app, calls, core, connections: () => connections,
    update: (...args) => update(...args), updateEntity: (...args) => updateEntity(...args) };
}

test('the HA bridge accepts only authenticated Ingress upgrades and bounded commands', async t => {
  const app = await fixture(t);
  const wsUrl = base => base.replace('http:', 'ws:') + '/api/ha/websocket';
  const untrusted = await testApplication(t, { addonIngress: true });
  for (const [url, headers] of [[wsUrl(untrusted.base), { 'X-Forwarded-For': '172.30.32.2' }],
    [wsUrl(app.base), { 'Sec-Fetch-Site': 'cross-site' }]]) {
    const denied = new WebSocket(url, { headers });
    assert.match((await once(denied, 'error'))[0].message, /403/);
  }
  const client = new WebSocket(wsUrl(app.base));
  const read = async () => JSON.parse((await once(client, 'message'))[0]);
  assert.deepEqual(await read(), { type: 'auth_ok' });
  let id = 0;
  for (const request of [
    { type: 'auth/current_user' }, { type: 'config/area_registry/list' },
    { type: 'subscribe_events', event_type: 'all' },
    { type: 'call_service', domain: 'homeassistant', service: 'restart', service_data: {} },
    { type: 'call_service', domain: 'light', service: 'turn_on', target: { entity_id: 'light.a' }, service_data: { entity_id: 'all' } },
    { type: 'call_service', domain: 'light', service: 'turn_on', target: { area_id: 'all' }, service_data: {} },
  ]) {
    client.send(JSON.stringify({ id: ++id, ...request }));
    assert.equal((await read()).success, false);
  }
  assert.deepEqual(app.calls.map(m => m.type), ['auth/current_user']);
  client.close();
  await once(client, 'close');
});

test('fan and switch controls pass the whitelist with their fields intact', async t => {
  const app = await fixture(t);
  const client = new WebSocket(app.base.replace('http:', 'ws:') + '/api/ha/websocket');
  const read = async () => JSON.parse((await once(client, 'message'))[0]);
  assert.deepEqual(await read(), { type: 'auth_ok' });
  let id = 0;
  const call = (domain, service, target, service_data) => {
    client.send(JSON.stringify({ id: ++id, type: 'call_service', domain, service, target, service_data }));
    return read();
  };
  // Purifier and fresh-air controls: power toggles and fan speed steps.
  assert.equal((await call('fan', 'turn_on', { entity_id: 'fan.purifier' }, { percentage: 33 })).success, true);
  assert.equal((await call('fan', 'set_percentage', { entity_id: 'fan.purifier' }, { percentage: 66 })).success, true);
  assert.equal((await call('fan', 'turn_off', { entity_id: 'fan.purifier' }, {})).success, true);
  assert.equal((await call('switch', 'turn_on', { entity_id: 'switch.plug' }, {})).success, true);
  assert.equal((await call('switch', 'turn_off', { entity_id: 'switch.plug' }, {})).success, true);
  // The forwarded commands keep only the whitelisted shape.
  assert.deepEqual(app.calls.filter(m => m.type === 'call_service').map(m => [m.domain, m.service, m.target, m.service_data]), [
    ['fan', 'turn_on', { entity_id: 'fan.purifier' }, { percentage: 33 }],
    ['fan', 'set_percentage', { entity_id: 'fan.purifier' }, { percentage: 66 }],
    ['fan', 'turn_off', { entity_id: 'fan.purifier' }, {}],
    ['switch', 'turn_on', { entity_id: 'switch.plug' }, {}],
    ['switch', 'turn_off', { entity_id: 'switch.plug' }, {}],
  ]);
  // Injection attempts stay inside the deny-by-default bridge.
  for (const rejected of [
    ['fan', 'set_percentage', { entity_id: 'fan.purifier' }, { percentage: 50, entity_id: 'all' }],
    ['fan', 'set_percentage', { entity_id: 'fan.purifier' }, { speed: 5 }],
    ['switch', 'turn_on', { entity_id: 'fan.purifier' }, {}],
    ['fan', 'turn_on', { entity_id: 'fan.purifier', area_id: 'living' }, { percentage: 10 }],
    ['fan', 'turn_on', { entity_id: 'light.a' }, {}],
  ]) {
    assert.equal((await call(...rejected)).success, false, JSON.stringify(rejected));
  }
  assert.equal(app.calls.filter(m => m.type === 'call_service').length, 5, 'rejected calls never reach Core');
  client.close();
  await once(client, 'close');
});

test('water heater bridge accepts only power and numeric single temperature commands', async t => {
  const app = await fixture(t);
  const socket = new WebSocket(app.base.replace('http:', 'ws:') + '/api/ha/websocket');
  const read = async () => JSON.parse((await once(socket, 'message'))[0]);
  assert.equal((await read()).type, 'auth_ok');
  const target = { entity_id: 'water_heater.test' };
  let id = 0;
  async function call(service, service_data, to = target) {
    socket.send(JSON.stringify({ id: ++id, type: 'call_service', domain: 'water_heater', service, target: to, service_data }));
    return (await read()).success;
  }
  try {
    assert.equal(await call('turn_on', {}), true);
    assert.equal(await call('set_temperature', { temperature: 47.5 }), true);
    assert.equal(await call('turn_off', {}), true);
    assert.equal(await call('set_temperature', {}), false);
    assert.equal(await call('set_temperature', { temperature: '47.5' }), false);
    assert.equal(await call('set_temperature', { temperature: 47, operation_mode: 'gas' }), false);
    assert.equal(await call('set_temperature', { temperature: 47 }, {entity_id: 'switch.test'}), false);
    assert.equal(await call('turn_on', { temperature: 47 }), false);
    assert.equal(await call('set_operation_mode', { operation_mode: 'gas' }), false);
    assert.deepEqual(app.calls.filter(m => m.type === 'call_service').map(m => [m.domain, m.service, m.target, m.service_data]),
      [['water_heater', 'turn_on', target, {}], ['water_heater', 'set_temperature', target, {temperature:47.5}],
        ['water_heater', 'turn_off', target, {}]]);
  } finally {
    socket.close();
  }
});

test('select and lock bridge enforces known options and empty lock payloads', async t => {
  const app = await fixture(t);
  const socket = new WebSocket(app.base.replace('http:', 'ws:') + '/api/ha/websocket');
  const read = async () => JSON.parse((await once(socket, 'message'))[0]);
  assert.equal((await read()).type, 'auth_ok');
  let id = 0;
  const call = (domain, service, target, service_data) => {
    socket.send(JSON.stringify({ id: ++id, type: 'call_service', domain, service, target, service_data }));
    return read();
  };
  try {
    // Seed the bridge's option cache from Core's get_states result.
    socket.send(JSON.stringify({ id: ++id, type: 'get_states' }));
    assert.equal((await read()).success, true);
    socket.send(JSON.stringify({ id: ++id, type: 'subscribe_events', event_type: 'state_changed' }));
    assert.equal((await read()).success, true);
    const select = { entity_id: 'select.wash_program' };
    const lock = { entity_id: 'lock.wash_child_lock' };
    assert.equal((await call('select', 'select_option', select, { option: 'quick' })).success, true);
    assert.equal((await call('lock', 'lock', lock, {})).success, true);
    assert.equal((await call('lock', 'unlock', lock, {})).success, true);
    for (const rejected of [
      ['select', 'select_option', select, { option: 'unknown-mode' }],
      ['select', 'select_option', select, { option: 1 }],
      ['select', 'select_option', select, {}],
      ['select', 'select_option', select, { option: 'quick', entity_id: 'all' }],
      ['select', 'select_option', lock, { option: 'quick' }],
      ['select', 'select_option', { entity_id: 'select.unseen' }, { option: 'quick' }],
      ['select', 'turn_on', select, {}],
      ['lock', 'lock', lock, { code: '1234' }],
      ['lock', 'select_option', lock, { option: 'quick' }],
    ]) {
      assert.equal((await call(...rejected)).success, false, JSON.stringify(rejected));
    }
    assert.deepEqual(app.calls.filter(m => m.type === 'call_service').map(m => [m.domain, m.service, m.target, m.service_data]), [
      ['select', 'select_option', select, { option: 'quick' }],
      ['lock', 'lock', lock, {}],
      ['lock', 'unlock', lock, {}],
    ]);
    // Options learned from state_changed replace the cached allowlist.
    app.updateEntity('select.wash_program', 'cotton', { options: ['cotton', 'eco'] });
    assert.equal((await read()).type, 'event');
    assert.equal((await call('select', 'select_option', select, { option: 'eco' })).success, true);
    assert.equal((await call('select', 'select_option', select, { option: 'quick' })).success, false);
  } finally {
    socket.close();
  }
});

test('missing add-on credentials fail closed without offering manual credentials', async t => {
  const app = await testApplication(t, { ...ingress, connectCore() { assert.fail('no credentials'); } });
  const client = new WebSocket(app.base.replace('http:', 'ws:') + '/api/ha/websocket');
  const closed = once(client, 'close');
  assert.deepEqual(JSON.parse((await once(client, 'message'))[0]), { type: 'auth_invalid' });
  await closed;
  assert.equal((await app.request('/api/settings')).json().managed, true);
});

test('add-on connects through prefixed Ingress, updates room metrics and isolates room controls', async t => {
  const app = await fixture(t);
  const previous = { haUrl: 'https://example.invalid', token: 'old-test-token', autoConnect: false };
  app.store.saveSettings(previous);
  assert.deepEqual((await app.request('/api/settings')).json(), { managed: true, autoConnect: true });
  assert.equal((await app.request('/api/settings', 'PUT', previous)).status, 405);
  app.store.savePreferences({ guided: true });
  const zone = (id, x, environment) => ({ id, name: '客厅', environment, points: [
    {x,z:-1}, {x:x+2,z:-1}, {x:x+2,z:1}, {x,z:1},
  ] });
  const lamp = (id, x) => ({ id, name: id, type: 'light', x, y: 1, z: 0, entityId: 'light.' + id });
  app.store.saveLayout({ version: 5, activeFloorId: 'f1', floors: [
    { id: 'f1', name: '一楼', walls: [], zones: [zone('left', -2, { temperature: 'sensor.t', humidity: 'sensor.rh' }), zone('right', 0)],
      devices: [lamp('a', -1), lamp('b', 1), lamp('offline', -1.2),
        { id: 'plug', name: '插座', type: 'switch', x: -1, z: 0, entityId: 'switch.plug' }] },
    { id: 'f2', name: '二楼', walls: [], zones: [zone('other', -2)], devices: [lamp('c', -1)] },
  ] });
  // Simulate Supervisor stripping the session prefix for both HTTP and WS.
  for (const event of ['request', 'upgrade']) app.server.prependListener(event, req => {
    if (req.url.startsWith(prefix)) req.url = '/' + req.url.slice(prefix.length);
  });
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(12000);
  const errors = [], frames = [], paths = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('websocket', ws => {
    paths.push(new URL(ws.url()).pathname);
    for (const event of ['framesent', 'framereceived']) ws.on(event, frame => frames.push(String(frame.payload)));
  });
  await page.goto(app.base + prefix);
  const connected = () => page.locator('#ui-stage-eyebrow').filter({ hasText: 'HA 在线' }).waitFor();
  await connected();
  const room = id => page.locator('#room-deck section:has([data-device="' + id + '"]) h2');
  await room('a').locator('small').filter({ hasText: '23℃ · 48%' }).waitFor();
  assert.equal(await room('b').locator('small').textContent(), '1 台');
  app.update('sensor.t', '25');
  await room('a').locator('small').filter({ hasText: '25℃ · 48%' }).waitFor();
  await room('a').press('Enter');
  for (const [label, result] of [['全开','开启'], ['全关','关闭']]) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await page.locator('#room-power p').filter({ hasText: result + ' 1 台 · 跳过 1' }).waitFor();
  }
  await page.keyboard.press('Escape');
  assert.deepEqual(app.calls.filter(m => m.type === 'call_service').map(m => [m.target.entity_id, m.service]),
    [['light.a', 'turn_on'], ['light.a', 'turn_off']]);
  for (const socket of app.core.clients) socket.terminate();
  await page.locator('#ui-stage-eyebrow').filter({ hasText: 'HA 离线' }).waitFor();
  await connected();
  await page.click('#btn-edit-toggle');
  await page.click('#btn-settings');
  await page.locator('#editor-settings-dialog #ha-managed').waitFor();
  assert.equal(await page.locator('[data-ha-manual]:visible').count(), 0);
  await page.click('#btn-ha-connect');
  await page.locator('#ha-connection-detail').filter({ hasText: '未连接' }).waitFor();
  await page.click('#btn-ha-connect');
  await page.locator('#ha-connection-detail').filter({ hasText: '已连接' }).waitFor();
  assert.equal(app.connections(), 3);
  assert.deepEqual(paths, Array(3).fill(prefix + 'api/ha/websocket'));
  assert.ok(!frames.some(text => [token, previous.token, 'private-test-user'].some(secret => text.includes(secret))));
  assert.deepEqual(app.store.loadSettings(), previous);
  assert.deepEqual(errors, []);
});
