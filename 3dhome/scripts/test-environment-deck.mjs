import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { newSQLiteContext, seedSQLite } from './sqlite-browser-fixture.mjs';

test('环境预览：未指定分类的地暖和壁挂空调归到环境，空楼层保留可收起的设备栏', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const populated of [true, false]) {
    const ctx = await newSQLiteContext(browser, {
      viewport: { width: 1366, height: 850 }, hasTouch: true, reducedMotion: 'reduce',
    });
    try {
      seedSQLite(ctx, {
        version: 5, revision: 1, activeFloorId: 'f', floors: [{
          id: 'f', name: '1F', floorBounds: { minX: -5, maxX: 5, minZ: -4, maxZ: 4 },
          devices: populated ? [{ id: 'heat', type: 'climate', name: '客厅地暖', x: -2, y: 1, z: 1,
            on: true, temperature: 23, hvacMode: 'heat' }] : [],
          furniture: populated ? [{ id: 'ac', type: 'wallAc', name: '壁挂空调', x: 2, y: 0, z: -2, rotY: 0 }] : [],
        }],
      });
      const page = await ctx.newPage();
      page.setDefaultTimeout(6000);
      await page.goto('/');
      await page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 20000 });
      const select = async mode => {
        const tab = '#mode-tabs [data-mode="' + mode + '"]';
        await page.locator(tab).click();
        await page.locator(tab + '[aria-pressed=true]').waitFor();
      };
      await select('env');
      await page.locator('#room-deck').waitFor();
      const handle = page.locator('#room-deck-handle');
      if (!populated) {
        await page.locator('#room-deck .room-deck-empty').filter({ hasText: '本层暂无环境设备' }).waitFor();
        await handle.click();
        await page.locator('#room-deck').waitFor({ state: 'hidden' });
        assert.equal(await handle.getAttribute('aria-expanded'), 'false');
        continue;
      }
      const count = mode => page.locator('#mode-tabs [data-mode="' + mode + '"] .ui-mode-count').textContent();
      assert.equal(await count('env'), '2');
      const tiles = page.locator('#room-deck .room-tile:visible');
      assert.equal(await tiles.count(), 2);
      assert.match(await page.locator('.room-tile.lit[data-device="heat"]').innerText(), /制热 23°C/);
      const dialog = page.locator('#device-card-dialog');
      for (const [id, name, panel] of [['heat', '客厅地暖', 'panel'], ['model:ac', '壁挂空调', 'furniture-control']]) {
        await page.locator('#labels .device-label[data-id="' + id + '"]').waitFor();
        await page.locator('#room-deck .room-tile[data-device="' + id + '"]').click();
        await dialog.waitFor();
        assert.equal((await page.locator('#' + panel + '-title').textContent()).trim(), name);
        const detail = page.locator(id === 'heat' ? '#control-panel' : '#furniture-control-panel');
        assert.equal(await detail.getAttribute('data-card-kind'), id === 'heat' ? 'thermostat' : 'climate');
        assert.equal(await detail.locator('.ac-air').count(), id === 'heat' ? 0 : 1);
        await page.locator('#' + panel + '-close').click();
        await dialog.waitFor({ state: 'hidden' });
      }
      await select('devices');
      assert.equal(await count('devices'), '0');
      await page.locator('#room-deck').waitFor({ state: 'hidden' });
      await page.locator('#labels .device-label:visible').first().waitFor({ state: 'hidden' });
      assert.equal(await tiles.count(), 0);
      assert.equal(await page.locator('#labels .device-label:visible').count(), 0);
      await select('env');
      await page.setViewportSize({ width: 390, height: 844 });
      await page.locator('#room-deck-handle[aria-haspopup=dialog]').tap();
      const narrowTiles = page.locator('#room-deck-dialog .room-tile:visible');
      await narrowTiles.first().waitFor();
      assert.equal(await narrowTiles.count(), 2);
      await page.locator('#room-deck-close').tap();
    } finally {
      await ctx.close();
    }
  }
});

test('在电器中搜索地暖，添加恒温器并手动改分类后保存、重载', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const ctx = await newSQLiteContext(browser, { viewport: { width: 1366, height: 850 }, reducedMotion: 'reduce' });
  try {
    seedSQLite(ctx, { version: 5, revision: 1, activeFloorId: 'f', floors: [{ id: 'f', name: '一层' }] });
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    await page.goto('/');
    await page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 20000 });
    await page.click('#btn-edit-toggle');
    await page.click('#editor-workspaces [data-workspace=appliances]');
    await page.fill('#furniture-search', '地暖');
    await page.click('[data-device-type=climate] .device-keyboard-place');
    await page.click('#control-panel .property-advanced summary');
    assert.equal(await page.inputValue('#device-type'), 'climate');
    assert.equal(await page.inputValue('#device-layer'), 'env');
    await page.selectOption('#device-layer', 'devices');
    const saved = page.waitForResponse(res => res.url().endsWith('/api/layout') && res.request().method() === 'PUT');
    await page.click('#btn-save');
    assert.ok((await saved).ok());
    await page.reload();
    await page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 20000 });
    await page.click('#mode-tabs [data-mode=devices]');
    await page.locator('#room-deck .room-tile').filter({ hasText: '恒温器' }).waitFor();
    assert.equal(await page.locator('#mode-tabs [data-mode=env] .ui-mode-count').textContent(), '0');
  } finally {
    await ctx.close();
  }
});

test('净水器与新风/净化旧模型在环境预览出现，保留合集、控制与手动分类覆盖', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const ctx = await newSQLiteContext(browser, { viewport: { width: 1366, height: 850 }, reducedMotion: 'reduce' });
  try {
    const legacyDevices = [
      { id: 'wp', type: 'switch', name: '净水器', modelId: 'water-purifier-white', layerId: 'devices',
        entityId: 'switch.wp_power', x: -2.5, y: 0, z: -1,
        metricBindings: { outTds: 'sensor.wp_tds', filter1: 'sensor.wp_f1', filter2: 'sensor.wp_f2', power: 'switch.wp_power' } },
      { id: 'ap', type: 'fan', name: '客厅空气净化器', modelId: 'air-purifier-white', layerId: 'devices',
        entityId: 'fan.living_ap', x: -1, y: 0, z: 0.5,
        metricBindings: { filter1: 'sensor.ap_f1', filter2: 'sensor.ap_f2', filter3: 'sensor.ap_f3' } },
      { id: 'ac', type: 'climate', name: '客厅空调', layerId: 'env', entityId: 'climate.living_ac', x: -2, y: 1.5, z: 2 },
      { id: 'ef', type: 'fan', name: '新风换气扇', modelId: 'exhaust-fan-white', layerId: 'devices',
        entityId: 'fan.bath_exhaust', x: 2, y: 2.4, z: 1, metricBindings: { filter1: 'sensor.ef_f1' } },
      { id: 'plug', type: 'switch', name: '普通插座', layerId: 'devices', entityId: 'switch.plug', x: -3, y: 1, z: 2 },
      { id: 'grp-ap', type: 'fan', name: '组合净化器', modelId: 'air-purifier-white', layerId: 'devices',
        collectionId: 'dev-grp', x: 1, y: 0, z: -2 },
      { id: 'grp-plug', type: 'switch', name: '组合插座', layerId: 'devices',
        collectionId: 'dev-grp', x: 2, y: 1, z: -2 },
    ];
    seedSQLite(ctx, {
      version: 5, revision: 1, activeFloorId: 'f', floors: [{
        id: 'f', name: '1F', floorBounds: { minX: -5, maxX: 5, minZ: -4, maxZ: 4 },
        walls: [], doors: [], windows: [], furniture: [],
        zones: [
          { id: 'living', name: '客厅', points: [{ x: -4, z: -3 }, { x: 0, z: -3 }, { x: 0, z: 3 }, { x: -4, z: 3 }] },
          { id: 'fresh', name: '新风区', points: [{ x: 0, z: -3 }, { x: 4, z: -3 }, { x: 4, z: 3 }, { x: 0, z: 3 }] },
        ],
        devices: legacyDevices,
        deviceCollections: [{ id: 'dev-grp', name: '设备组合', layerId: 'devices', x: 1.5, y: 1, z: -2 }],
      }],
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    await page.goto('/');
    await page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 20000 });

    // Inject mock HA states without firing the connected toast that can cover tabs.
    await page.evaluate(async () => {
      const { ha } = await import('/js/devices/devices-panel.js');
      window.envCalls = [];
      ha.callService = async (domain, service, data, target) => {
        window.envCalls.push({ service: domain + '.' + service, entity: target.entity_id, data });
      };
      const fixtures = {
        'switch.wp_power': { state: 'on', attributes: {} },
        'sensor.wp_tds': { state: '90', attributes: { unit_of_measurement: 'ppm' } },
        'sensor.wp_f1': { state: '95', attributes: { unit_of_measurement: '%' } },
        'sensor.wp_f2': { state: '30', attributes: { unit_of_measurement: '%' } },
        'fan.living_ap': { state: 'on', attributes: { percentage: 50, supported_features: 49 } },
        'sensor.ap_f1': { state: '80', attributes: { unit_of_measurement: '%' } },
        'sensor.ap_f2': { state: '60', attributes: { unit_of_measurement: '%' } },
        'sensor.ap_f3': { state: '40', attributes: { unit_of_measurement: '%' } },
        'fan.bath_exhaust': { state: 'off', attributes: { percentage: 0, supported_features: 49 } },
        'sensor.ef_f1': { state: '70', attributes: { unit_of_measurement: '%' } },
        'switch.plug': { state: 'off', attributes: {} },
        'climate.living_ac': { state: 'cool', attributes: { hvac_modes: ['off', 'cool'], temperature: 25, supported_features: 1 } },
      };
      for (const [id, item] of Object.entries(fixtures)) {
        const event = { entity_id: id, ...item };
        ha.states.set(id, event);
      }
      ha.status = 'connected';
      ha.ready = true;
      for (const [id, event] of ha.states) for (const listener of ha.listeners) listener(id, event);
      document.dispatchEvent(new Event('deviceviewschange'));
    });

    const select = async mode => {
      const tab = page.locator(`#mode-tabs [data-mode="${mode}"]`);
      if (await tab.getAttribute('aria-pressed') !== 'true') await tab.click();
      await page.locator(`#mode-tabs [data-mode="${mode}"][aria-pressed=true]`).waitFor();
    };
    const count = mode => page.locator(`#mode-tabs [data-mode="${mode}"] .ui-mode-count`).textContent();
    const visibleTileIds = () => page.locator('#room-deck .room-tile').evaluateAll(nodes =>
      nodes.filter(n => n.getBoundingClientRect().width > 0).map(n => n.dataset.device).sort());
    const labelSummary = () => page.evaluate(async () => {
      const { currentLabelItems } = await import('/js/ui/labels/overlays.js');
      return currentLabelItems().map(item => ({ id: item.deviceId || item.id, kind: item.kind, count: item.count }));
    });

    await select('env');
    await page.waitForFunction(() => document.querySelectorAll('#room-deck .room-tile').length === 4);
    assert.equal(await count('env'), '4', 'env count includes legacy devices-default purifier, purifier fan, exhaust fan and AC');
    assert.equal(await count('devices'), '3', 'devices count excludes ungrouped legacy defaults but keeps plug and devices group members');
    assert.deepEqual(await visibleTileIds(), ['ac', 'ap', 'ef', 'wp']);

    // Area grouping inside 环境: 客厅 has wp/ap/ac (plug is in 设备 category), 新风区 has ef.
    const sections = await page.locator('#room-deck section').evaluateAll(nodes => nodes.map(section => ({
      room: section.dataset.room,
      summary: section.querySelector('h2 small').textContent,
      tiles: [...section.querySelectorAll('.room-tile')].map(tile => tile.dataset.device).sort(),
    })));
    assert.deepEqual(sections, [
      { room: '客厅', summary: '3 台', tiles: ['ac', 'ap', 'wp'] },
      { room: '新风区', summary: '1 台', tiles: ['ef'] },
    ]);

    const envLabels = await labelSummary();
    assert.deepEqual(envLabels.map(item => item.id).sort(), ['ac', 'ap', 'ef', 'wp']);
    assert.ok(envLabels.every(item => item.kind === 'device'), 'devices collections stay out of env labels');

    // Stored v5 layerId is untouched by runtime preview mapping.
    const storedLayers = await page.evaluate(async () => {
      const { captureCurrentFloorData } = await import('/js/features/floors/floors.js');
      return captureCurrentFloorData().devices.map(d => [d.id, d.layerId]);
    });
    assert.deepEqual(Object.fromEntries(storedLayers), Object.fromEntries(legacyDevices.map(d => [d.id, d.layerId])));

    // Room power dialog in env uses the same category members without error.
    await page.locator('#room-deck section[data-room="客厅"] h2').click();
    await page.locator('#room-power[open]').waitFor();
    assert.match(await page.locator('#room-power-title').innerText(), /客厅 · 环境/);
    await page.locator('#room-power header button').click();

    // Open original rich detail cards from env room tiles via Shift+Enter.
    const openFromEnv = async (id, details = true) => {
      const tile = page.locator(`#room-deck .room-tile[data-device="${id}"]`);
      await tile.waitFor({ state: 'visible' });
      if (details) await tile.press('Shift+Enter');
      else await tile.click();
      await page.locator('#device-card-dialog #panel-dock.device-card-open').waitFor();
    };
    const closeCard = async () => {
      await page.keyboard.press('Escape');
      await page.locator('#device-card-dialog').waitFor({ state: 'hidden' });
    };

    await openFromEnv('wp', false);
    assert.equal(await page.locator('#control-panel').getAttribute('data-card-kind'), 'water-purifier');
    assert.ok(!(await page.evaluate(() => window.envCalls)).some(call => call.entity === 'switch.wp_power'),
      'clicking the purifier room card opens details instead of toggling power');
    assert.equal(await page.locator('#control-panel .card-metric strong').innerText(), '90 ppm');
    assert.equal(await page.locator('#control-panel .card-filter-item').count(), 2);
    await closeCard();

    await openFromEnv('ap');
    assert.equal(await page.locator('#control-panel').getAttribute('data-card-kind'), 'air-purifier');
    assert.equal(await page.locator('#control-panel .card-filter-item').count(), 3);
    assert.equal(await page.locator('#control-panel .card-metric strong').innerText(), '50%');
    assert.ok(await page.locator('#brightness-row').isVisible(), 'fan speed rail stays available in env detail');
    await page.locator('#brightness').press('End');
    await page.waitForFunction(() => window.envCalls.some(call => call.service === 'fan.set_percentage' && call.entity === 'fan.living_ap'));
    assert.deepEqual((await page.evaluate(() => window.envCalls)).filter(c => c.entity === 'fan.living_ap').pop(),
      { service: 'fan.set_percentage', entity: 'fan.living_ap', data: { percentage: 100 } });
    await closeCard();

    await openFromEnv('ef');
    assert.equal(await page.locator('#control-panel').getAttribute('data-card-kind'), 'exhaust-fan');
    assert.equal(await page.locator('#control-panel .card-filter-item').count(), 1);
    assert.match(await page.locator('.card-filter-item[data-filter-key="filter1"]').innerText(), /70 %/);
    await page.locator('#control-panel #power-row .switch').click();
    await page.waitForFunction(() => window.envCalls.some(call => call.service === 'fan.turn_on' && call.entity === 'fan.bath_exhaust'));
    await closeCard();

    // Devices collection stays whole in 设备 labels; no split or duplicate members.
    await select('devices');
    await page.locator('#room-deck .room-tile[data-device="plug"]').waitFor({ state: 'visible' });
    assert.deepEqual(await visibleTileIds(), ['grp-ap', 'grp-plug', 'plug']);
    const devLabels = await labelSummary();
    assert.deepEqual(devLabels, [
      { id: 'dev-grp', kind: 'collection', count: 2 }, { id: 'plug', kind: 'device', count: undefined },
    ]);
    assert.equal(await page.locator('#labels .device-label:visible').count(), 2);
    assert.ok(!(await labelSummary()).some(item => item.id === 'grp-ap'), 'grouped purifier is not a standalone label outside its group');

    // Manual category overrides for legacy models are respected and persist through save/reload.
    await page.locator('#btn-edit-toggle').click();
    await page.waitForFunction(() => document.body.classList.contains('edit-mode'));
    for (const [id, layer] of [['ap', 'security'], ['wp', 'lighting']]) {
      await page.evaluate(async id => { (await import('/js/devices/devices-panel.js')).openPanel(id); }, id);
      await page.evaluate(() => { document.querySelector('#control-panel details.property-advanced').open = true; });
      await page.locator('#device-layer').waitFor({ state: 'visible' });
      await page.selectOption('#device-layer', layer);
      await page.evaluate(async ([id, layer]) => {
        const { state } = await import('/js/core/state/state.js');
        window.__editedLayersOk = window.__editedLayersOk || new Set();
        if (state.devices.find(d => d.id === id)?.layerId === layer) window.__editedLayersOk.add(id);
      }, [id, layer]);
    }
    await page.waitForFunction(() => window.__editedLayersOk?.size === 2);
    const editedLayers = await page.evaluate(async () => {
      const { captureCurrentFloorData } = await import('/js/features/floors/floors.js');
      return Object.fromEntries(captureCurrentFloorData().devices.map(d => [d.id, d.layerId]));
    });
    assert.equal(editedLayers.ap, 'security');
    assert.equal(editedLayers.wp, 'lighting');
    assert.equal(editedLayers.ef, 'devices', 'untouched legacy model keeps its saved layerId');

    const saved = page.waitForResponse(res => res.url().endsWith('/api/layout') && res.request().method() === 'PUT');
    await page.click('#btn-save');
    assert.ok((await saved).ok());
    await page.locator('#btn-edit-toggle').click();
    await page.waitForFunction(() => !document.body.classList.contains('edit-mode'));

    await select('env');
    await page.waitForFunction(() => document.querySelectorAll('#room-deck .room-tile').length === 2);
    assert.equal(await count('env'), '2');
    assert.deepEqual(await visibleTileIds(), ['ac', 'ef']);
    await select('security');
    await page.locator('#room-deck .room-tile[data-device="ap"]').waitFor({ state: 'visible' });
    await page.locator('#room-deck .room-tile[data-device="ap"]').press('Shift+Enter');
    await page.locator('#device-card-dialog #panel-dock.device-card-open').waitFor();
    assert.equal(await page.locator('#control-panel').getAttribute('data-card-kind'), 'air-purifier');
    await closeCard();
    await select('lighting');
    await page.locator('#room-deck .room-tile[data-device="wp"]').waitFor({ state: 'visible' });

    await page.reload();
    await page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 20000 });
    await select('env');
    await page.waitForFunction(() => document.querySelectorAll('#room-deck .room-tile').length === 2);
    assert.deepEqual(await visibleTileIds(), ['ac', 'ef']);
    assert.equal(await count('env'), '2');
    const persisted = await page.evaluate(async () => {
      const { captureCurrentFloorData } = await import('/js/features/floors/floors.js');
      return Object.fromEntries(captureCurrentFloorData().devices.map(d => [d.id, d.layerId]));
    });
    assert.equal(persisted.ap, 'security');
    assert.equal(persisted.wp, 'lighting');
    assert.equal(persisted.ef, 'devices');
  } finally {
    await ctx.close();
  }
});

test('电器目录新放置净水器/空气净化器/换气扇默认归入环境且支持手动改分类', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const ctx = await newSQLiteContext(browser, { viewport: { width: 1366, height: 850 }, reducedMotion: 'reduce' });
  try {
    seedSQLite(ctx, { version: 5, revision: 1, activeFloorId: 'f', floors: [{
      id: 'f', name: '一层', floorBounds: { minX: -5, maxX: 5, minZ: -4, maxZ: 4 }, walls: [], doors: [], windows: [], zones: [], devices: [], furniture: [],
    }] });
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    await page.goto('/');
    await page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 20000 });
    await page.click('#btn-edit-toggle');
    await page.waitForFunction(() => document.body.classList.contains('edit-mode'));

    await page.evaluate(async () => { window.__stateRef = (await import('/js/core/state/state.js')).state; });
    const specs = [
      { query: '净水器', modelId: 'water-purifier-white' },
      { query: '空气净化器', modelId: 'air-purifier-white' },
      { query: '换气扇', modelId: 'exhaust-fan-white' },
    ];
    for (const { query, modelId } of specs) {
      if (!await page.locator('#furniture-search').isVisible()) {
        await page.click('#editor-workspaces [data-workspace=appliances]');
      }
      await page.locator('#furniture-search').waitFor({ state: 'visible' });
      await page.fill('#furniture-search', query);
      const button = page.locator(`#catalog-grid [data-model-id="${modelId}"] .device-keyboard-place`);
      await button.waitFor({ state: 'visible' });
      await button.click();
      await page.waitForFunction(modelId =>
        window.__stateRef.devices.filter(d => d.modelId === modelId).length === 1, modelId);
      const placed = await page.evaluate(modelId =>
        window.__stateRef.devices.filter(d => d.modelId === modelId).map(d => ({ id: d.id, layerId: d.layerId })), modelId);
      assert.equal(placed.length, 1, modelId + ' was placed once');
      assert.equal(placed[0].layerId, 'env', modelId + ' saves explicit env layerId on new placement');
      if (modelId === 'water-purifier-white') {
        await page.evaluate(async id => { (await import('/js/devices/devices-panel.js')).openPanel(id); }, placed[0].id);
        assert.equal(await page.inputValue('#device-layer'), 'env', 'editor preview category shows 环境');
      }
    }

    // New placements have explicit env layerId, so they group into env collections cleanly.
    const collectionCheck = await page.evaluate(async () => {
      const { normalizeDeviceOrganization } = await import('/js/domain/devices/device-organization.js');
      const draft = {
        devices: window.__stateRef.devices.map(d => ({ ...d })),
        deviceCollections: [{ id: 'c1', name: '空气水环境', layerId: 'env', x: 0, y: 1, z: 0 }],
      };
      draft.devices[0].collectionId = 'c1';
      draft.devices[1].collectionId = 'c1';
      const normalized = normalizeDeviceOrganization(draft);
      return { count: normalized.deviceCollections.length, members: normalized.devices.filter(d => d.collectionId === 'c1').length };
    });
    assert.deepEqual(collectionCheck, { count: 1, members: 2 }, 'new env appliances group into env collections');

    // All three ungrouped placements appear in preview env cards.
    await page.click('#btn-edit-toggle');
    await page.waitForFunction(() => !document.body.classList.contains('edit-mode'));
    await page.click('#mode-tabs [data-mode="env"]');
    await page.waitForFunction(() => document.querySelectorAll('#room-deck .room-tile').length === 3);
    assert.equal(await page.locator('#mode-tabs [data-mode="env"] .ui-mode-count').innerText(), '3');
    const envCheck = await page.evaluate(async () => {
      const { currentDeviceRecords } = await import('/js/devices/device-runtime.js');
      const { matchesDevicePreviewLayer } = await import('/js/domain/devices/device-organization.js');
      return currentDeviceRecords().filter(d => matchesDevicePreviewLayer(d, 'env')).map(d => d.modelId).sort();
    });
    assert.deepEqual(envCheck, specs.map(s => s.modelId).sort());

    // Manual category override on a newly placed model moves it out of env in preview.
    await page.click('#btn-edit-toggle');
    await page.waitForFunction(() => document.body.classList.contains('edit-mode'));
    const exhaustId = await page.evaluate(async () => {
      const dev = window.__stateRef.devices.find(d => d.modelId === 'exhaust-fan-white');
      const { openPanel } = await import('/js/devices/devices-panel.js');
      openPanel(dev.id);
      return dev.id;
    });
    await page.evaluate(() => { document.querySelector('#control-panel details.property-advanced').open = true; });
    await page.locator('#device-layer').waitFor({ state: 'visible' });
    await page.selectOption('#device-layer', 'security');
    await page.waitForFunction(id => window.__stateRef.devices.find(d => d.id === id)?.layerId === 'security', exhaustId);
    await page.click('#btn-edit-toggle');
    await page.waitForFunction(() => !document.body.classList.contains('edit-mode'));
    await page.click('#mode-tabs [data-mode="security"]');
    await page.locator(`#room-deck .room-tile[data-device="${exhaustId}"]`).waitFor({ state: 'visible' });
    await page.click('#mode-tabs [data-mode="env"]');
    await page.waitForFunction(id => !document.querySelector(`#room-deck .room-tile[data-device="${id}"]`), exhaustId);
  } finally {
    await ctx.close();
  }
});


test('环境分类真实点击覆盖桌面和手机，空气质量风扇动画保持容器内', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const mobile of [false, true]) {
    const ctx = await newSQLiteContext(browser, {
      viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 850 },
      hasTouch: mobile,
      reducedMotion: 'no-preference',
    });
    try {
      seedSQLite(ctx, {
        version: 5, revision: 1, activeFloorId: 'f', floors: [{
          id: 'f', name: '一层', floorBounds: { minX: -5, maxX: 5, minZ: -4, maxZ: 4 },
          walls: [], doors: [], windows: [], zones: [], furniture: [], deviceCollections: [],
          devices: [
            { id: 'wp', type: 'switch', name: '厨房净水器', modelId: 'water-purifier-white', layerId: 'devices',
              entityId: 'switch.click_wp', x: -2.5, y: 0, z: -1.5,
              metricBindings: { power: 'switch.click_wp', outTds: 'sensor.click_wp_tds' } },
            { id: 'ef-old', type: 'fan', name: '旧布局换气扇', modelId: 'exhaust-fan', layerId: 'devices',
              entityId: 'fan.old_exhaust', x: 2.5, y: 2.4, z: -1.5 },
            { id: 'ef-new', type: 'fan', name: '新放置新风', modelId: 'exhaust-fan-white', layerId: 'env',
              entityId: 'fan.new_exhaust', x: 2.5, y: 2.4, z: 1.5 },
            { id: 'air', type: 'sensor', name: '空气质量检测仪', modelId: 'air-quality-monitor-white', layerId: 'env',
              entityId: 'sensor.click_air', x: -2.5, y: 1.5, z: 1.5,
              metricBindings: { co2: 'sensor.click_air', pm25: 'sensor.click_pm25' } },
          ],
        }],
      });
      const page = await ctx.newPage();
      page.setDefaultTimeout(9000);
      await page.goto('/');
      await page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 20000 });
      await page.evaluate(async () => {
        const { ha } = await import('/js/devices/devices-panel.js');
        window.envClickCalls = [];
        ha.callService = async (domain, service, data, target) => {
          window.envClickCalls.push({ service: domain + '.' + service, entity: target.entity_id, data });
        };
        const fixtures = {
          'switch.click_wp': { state: 'off', attributes: {} },
          'sensor.click_wp_tds': { state: '90', attributes: { unit_of_measurement: 'ppm' } },
          'fan.old_exhaust': { state: 'off', attributes: { supported_features: 49, percentage: 0 } },
          'fan.new_exhaust': { state: 'off', attributes: { supported_features: 49, percentage: 0 } },
          'sensor.click_air': { state: '462', attributes: { unit_of_measurement: 'ppm' } },
          'sensor.click_pm25': { state: '11', attributes: { unit_of_measurement: 'μg/m³' } },
        };
        for (const [id, item] of Object.entries(fixtures)) ha.states.set(id, { entity_id: id, ...item });
        ha.status = 'connected';
        ha.ready = true;
        for (const [id, event] of ha.states) for (const listener of ha.listeners) listener(id, event);
        document.dispatchEvent(new Event('deviceviewschange'));
      });
      const activate = locator => mobile ? locator.tap() : locator.click();
      const deviceDialog = page.locator('#device-card-dialog');
      const control = page.locator('#control-panel');
      const closeCard = async () => {
        await activate(page.locator('#panel-close'));
        await deviceDialog.waitFor({ state: 'hidden' });
      };
      const openDeck = async () => {
        if (mobile && !await page.locator('#room-deck-dialog[open]').count()) {
          await page.locator('#room-deck-handle').tap();
          await page.locator('#room-deck-dialog[open]').waitFor();
        }
      };

      await activate(page.locator('#mode-tabs [data-mode="env"]'));
      await page.locator('#mode-tabs [data-mode="env"][aria-pressed=true]').waitFor();
      assert.equal(await page.locator('#mode-tabs [data-mode="env"] .ui-mode-count').innerText(), '4');

      const wpLabel = page.locator('#labels .device-label[data-id="wp"]');
      await wpLabel.waitFor({ state: 'visible' });
      await activate(wpLabel);
      await deviceDialog.locator('#panel-dock.device-card-open').waitFor();
      assert.equal(await control.getAttribute('data-card-kind'), 'water-purifier');
      assert.equal(await page.evaluate(() => window.envClickCalls.length), 0,
        'a real label click opens purifier details without toggling its switch');
      await closeCard();

      await openDeck();
      const wpTile = page.locator('#room-deck .room-tile[data-device="wp"]');
      await wpTile.waitFor({ state: 'visible' });
      await activate(wpTile);
      await deviceDialog.locator('#panel-dock.device-card-open').waitFor();
      assert.equal(await control.getAttribute('data-card-kind'), 'water-purifier');
      assert.equal(await page.evaluate(() => window.envClickCalls.length), 0,
        'a real room-card click opens purifier details without toggling its switch');
      await closeCard();
      if (mobile) await page.locator('#room-deck-dialog[open]').waitFor();
      await openDeck();

      for (const [id, entity] of [['ef-old', 'fan.old_exhaust'], ['ef-new', 'fan.new_exhaust']]) {
        const tile = page.locator(`#room-deck .room-tile[data-device="${id}"]`);
        await tile.waitFor({ state: 'visible' });
        await activate(tile);
        await page.waitForFunction(entity =>
          window.envClickCalls.some(call => call.service === 'fan.turn_on' && call.entity === entity), entity);
      }
      const oldExhaust = page.locator('#room-deck .room-tile[data-device="ef-old"]');
      await oldExhaust.press('Shift+Enter');
      await deviceDialog.locator('#panel-dock.device-card-open').waitFor();
      assert.equal(await control.getAttribute('data-card-kind'), 'exhaust-fan');
      await closeCard();
      if (mobile) {
        await page.locator('#room-deck-dialog[open]').waitFor();
        await page.locator('#room-deck-close').tap();
        await page.locator('#room-deck-dialog').waitFor({ state: 'hidden' });
      }

      const airLabel = page.locator('#labels .device-label[data-id="air"]');
      await airLabel.waitFor({ state: 'visible' });
      await activate(airLabel);
      await deviceDialog.locator('#panel-dock.device-card-open').waitFor();
      assert.equal(await control.getAttribute('data-card-kind'), 'air-quality-monitor');
      assert.equal(await control.getAttribute('data-energized'), 'true');
      const rotor = control.locator('.card-art .fan-rotor');
      await rotor.waitFor({ state: 'visible' });
      const geometry = await rotor.evaluate(async element => {
        const svg = element.ownerSVGElement;
        const samples = [];
        for (let i = 0; i < 18; i++) {
          await new Promise(requestAnimationFrame);
          const box = element.getBoundingClientRect();
          const container = svg.getBoundingClientRect();
          const center = new DOMPoint(0, 0).matrixTransform(element.getScreenCTM());
          const expected = new DOMPoint(150, 76).matrixTransform(svg.getScreenCTM());
          samples.push({
            animation: getComputedStyle(element).animationName,
            centerError: Math.hypot(center.x - expected.x, center.y - expected.y),
            inside: box.left >= container.left - 1 && box.right <= container.right + 1
              && box.top >= container.top - 1 && box.bottom <= container.bottom + 1,
          });
        }
        return samples;
      });
      assert.ok(geometry.every(sample => sample.animation === 'card-blades'), 'air-quality rotor really animates');
      assert.ok(geometry.every(sample => sample.centerError < 1 && sample.inside),
        `${mobile ? 'mobile' : 'desktop'} air-quality rotor stays centered and contained: ${JSON.stringify(geometry)}`);
      await closeCard();
    } finally {
      await ctx.close();
    }
  }
});
