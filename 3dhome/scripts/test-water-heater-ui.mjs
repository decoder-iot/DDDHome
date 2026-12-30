import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import { newSQLiteContext, seedSQLite } from './sqlite-browser-fixture.mjs';

test('heater tiles open details before activation and only send supported commands', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const ctx = await newSQLiteContext(browser, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', hasTouch: true });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(7000);
  const eid = 'water_heater.example', horizontalId = 'water_heater.horizontal';
  seedSQLite(ctx,{ version: 5, activeFloorId: 'main', floors: [{
    id: 'main', name: '浴室', floorBounds:{minX:-3,maxX:3,minZ:-2,maxZ:2}, devices: [
      { id:'tank', type:'switch', modelId:'electric-water-heater-white', name:'电热水器', x:-1, y:1.9,z:0, entityId:eid },
      { id:'gas', type:'switch', modelId:'gas-water-heater-white', name:'燃气热水器', x:1, y:1.6,z:0, entityId:'switch.relay' },
      { id:'horizontal', type:'switch', modelId:'horizontal-water-heater-white', name:'横式电热水器', x:0, y:1.9,z:1, entityId:horizontalId },
    ],
  }] });
  await page.goto('/');
  await page.locator('#boot-loader').waitFor({state:'hidden', timeout:30000});
  await page.evaluate(async ([id,horizontal])=>{
    const {ha, openPanel} = await import('/js/devices/devices-panel.js');
    const {state} = await import('/js/core/state/state.js');
    const publish = (key,value,attributes) => {
      const entity = {entity_id:key,state:value,attributes};
      ha.states.set(key,entity);
      for(const fn of ha.listeners) fn(key,entity);
    };
    const setState=(s,features=9,temp=48,key=id)=>publish(key,s,{supported_features:features,temperature:temp,
      current_temperature:39,temperature_unit:'°C',min_temp:35,max_temp:65,target_temp_step:.5});
    window.qa = { calls:[], setState, openPanel };
    ha.ready=true;
    ha._setStatus('connected');
    ha.callService=async (domain,service,data,target)=>{
      qa.calls.push([domain,service,data,target.entity_id,state.editMode]);
      if(qa.reject) throw new Error('模拟拒绝');
      if([id,horizontal].includes(target.entity_id)) setState(service==='turn_off'?'off':'eco',9,data.temperature??48,target.entity_id);
    };
    setState('eco');
    setState('eco',9,42,horizontal);
    publish('switch.relay','off',{supported_features:9});
  },[eid,horizontalId]);
  const calls=()=>page.evaluate(()=>qa.calls.splice(0));
  const temp=page.locator('#device-climate-temperature'), power=page.locator('#power-row .switch');
  await page.click('#mode-tabs [data-mode=devices]');
  await page.click('#room-deck [data-device=tank]');
  const panel=page.locator('#device-card-dialog[open] #control-panel');
  await panel.waitFor();
  assert.equal(await panel.locator('.card-heading h3').innerText(),'电热水器');
  assert.equal(await panel.locator('.card-metric strong').innerText(),'39°C');
  assert.equal(await temp.inputValue(),'48');
  assert.deepEqual(await calls(),[]);
  const plus=page.getByRole('button',{name:'升高目标温度'});
  await plus.click();
  assert.deepEqual(await calls(),[['water_heater','set_temperature',{temperature:48.5},eid,false]]);
  await page.evaluate(()=>{qa.reject=true;});
  await plus.click();
  await page.waitForFunction(()=>document.querySelector('#device-climate-temperature').value==='48.5');
  assert.deepEqual(await calls(),[['water_heater','set_temperature',{temperature:49},eid,false]]);
  await page.evaluate(()=>{qa.reject=false; qa.setState('unavailable');});
  assert.ok(await temp.isDisabled());
  await page.evaluate(()=>qa.setState('on',8));
  assert.ok(await temp.isHidden());
  await power.click();
  assert.deepEqual(await calls(),[['water_heater','turn_off',{},eid,false]]);
  await page.evaluate(()=>qa.setState('eco',1));
  assert.ok(await power.isHidden());
  await page.click('#panel-close');
  await page.click('#room-deck [data-device=horizontal]');
  assert.equal(await panel.locator('.card-heading h3').innerText(),'横式电热水器');
  assert.equal(await temp.inputValue(),'42');
  assert.deepEqual(await calls(),[]);
  await plus.click();
  assert.deepEqual(await calls(),[['water_heater','set_temperature',{temperature:42.5},horizontalId,false]]);
  await page.evaluate(()=>qa.openPanel('gas'));
  assert.ok(await temp.isHidden());
  await page.setViewportSize({width:390,height:844});
  await power.tap();
  assert.deepEqual(await calls(),[['switch','turn_on',{},'switch.relay',false]]);
  assert.deepEqual(errors,[]);
});
