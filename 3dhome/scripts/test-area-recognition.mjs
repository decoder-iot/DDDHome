import assert from 'node:assert/strict';
import test from 'node:test';
import { areaAt, containsPoint, deviceArea, deviceAreaName, assignDeviceArea, buildRecognizedZones, validAreaBoundary } from '../js/domain/areas/areas.js';
import { zoneStatus, zoneStatuses, zoneOccupied } from '../js/domain/devices/home-logic.js';
import { polygonArea } from '../js/domain/layout/draw-geom.js';
import { normalizeWalls } from '../js/domain/layout/wall-topology.js';

const box = (left, top, right, bottom) => [
  { x: left, z: top }, { x: right, z: top }, { x: right, z: bottom }, { x: left, z: bottom },
];
const walls = (points, prefix = 'wall') => points.map(({ x: x1, z: z1 }, i) => {
  const { x: x2, z: z2 } = points[(i + 1) % points.length];
  return { id: prefix + i, x1, z1, x2, z2 };
});
const pin = (id, x, z) => ({ id, name: id, x, z });
const square = box(0, 0, 4, 4);
const divider = { id: 'divider', x1: 2, z1: 0, x2: 2, z2: 4 };

test('手动归属按 ID 统一安防和设备分区，同名区域无唯一对应时不误判', () => {
  const left = { id: 'left', name: '客厅', points: square };
  const right = { id: 'right', name: '书房', points: box(4, 0, 8, 4) };
  const zones = [left, right];
  const d = { type: 'binary_sensor', deviceClass: 'motion', on: true, x: 1, z: 2, room: '书房', zoneId: right.id };
  assignDeviceArea(d, zones);
  assert.equal(d.zoneId, right.id);
  right.name = '办公室';
  assert.equal(deviceAreaName(d, zones), right.name);
  assert.equal(zoneStatus(left, [d], null, zones), 'idle');
  assert.equal(zoneOccupied(right, [d], null, zones), true);
  d.roomAuto = true;
  assignDeviceArea(d, zones);
  assert.ok(!('zoneId' in d));
  assert.equal(zoneStatus(left, [d], null, zones), 'occupied');
  assert.equal(deviceArea({ room: '客厅', x: 5, z: 2 }, zones), right);
  assert.equal(deviceArea({ room: '客厅' }, [left, { ...right, name: '客厅' }]), null);
});

test('自动安防读取本层实时报警，不把燃气账单、滤芯或未绑定副本当成报警源', () => {
  const zone = { id: 'same-id', points: square };
  const otherFloor = { ...zone };
  const levels = {
    'sensor.gas': { state: '0', attributes: { unit_of_measurement: '%LEL' } },
    'binary_sensor.gas': { state: 'off', attributes: { device_class: 'gas' } },
    'binary_sensor.aux': { state: 'on', attributes: { device_class: 'problem' } },
  };
  const gas = { type: 'sensor', modelId: 'gas-safety-sensor-white', x: 2, z: 2, entityId: 'sensor.gas',
    metricBindings: { concentration: 'sensor.gas', status: 'binary_sensor.gas' } };
  const unrelated = [
    { type: 'sensor', modelId: 'gas-meter-white', on: true },
    { type: 'switch', modelId: 'water-purifier-white', metricBindings: { alarm: 'binary_sensor.aux' } },
    { type: 'binary_sensor', modelId: 'water-leak-sensor-white', on: true, stateText: 'on', entityId: null },
    { type: 'binary_sensor', deviceClass: 'door', on: true },
  ].map(device => ({ x: 1, z: 1, ...device }));
  const status = (target, devices) => zoneStatuses([target], devices, id => levels[id]).get(target);
  assert.equal(status(zone, [gas, ...unrelated]), 'idle');
  levels['sensor.gas'].state = '9';
  assert.equal(status(zone, [gas]), 'occupied', 'concentration alarm without a binary alarm');
  assert.equal(status(otherFloor, unrelated), 'idle', 'identical zone IDs on other floors are independent');
  levels['sensor.gas'].state = 'unavailable';
  assert.equal(status(zone, [gas]), 'unknown');
  levels['binary_sensor.gas'].state = 'on';
  assert.equal(status(zone, [gas]), 'occupied', 'binary alarm takes precedence over unavailable concentration');
  assert.equal(status({ ...zone, entityId: 'switch.missing' }, [gas]), 'unknown');
  assert.equal(status({ ...zone, entityId: 'binary_sensor.aux' }, []), 'occupied');
  assert.equal(status(zone, [{ type: 'binary_sensor', entityId: 'binary_sensor.gas', x: 1, z: 2 }]), 'occupied');
  assert.equal(status(zone, [{ ...gas, x: 22 }]), 'idle');
});

function checkArea(zone, area) {
  assert.ok(validAreaBoundary(zone.points), zone.name + ' must have a simple boundary');
  assert.ok(containsPoint(zone.points, zone), zone.name + ' must contain its own label');
  assert.equal(Math.abs(polygonArea(zone.points)), area);
}

function recognized({ walls, rooms }) {
  return buildRecognizedZones({ walls: normalizeWalls(walls, .001, 1800) }, rooms);
}

test('相邻区域按 T 形交点拆分，分离且反向的墙圈仍独立匹配，不取外包轮廓', () => {
  const floor = {
    walls: [...walls(square), divider, ...walls(box(6, 0, 9, 3).reverse(), 'other')],
    rooms: [pin('左', 1, 1), pin('右', 3, 1), pin('独立', 7, 1)],
  };
  const before = structuredClone(floor);
  const zones = recognized(floor);
  assert.equal(zones.length, 3);
  for (const label of floor.rooms) {
    const zone = areaAt(zones, label);
    assert.equal(zone?.id, label.id);
    checkArea(zone, label.id === '独立' ? 9 : 8);
  }
  assert.equal(areaAt(zones, { x: 5, z: 1 }), null);
  assert.deepEqual(floor, before);
});

test('未封闭的内部短隔墙不会让外墙圈折返或丢失', () => {
  const [zone] = recognized({ walls: [...walls(square), { ...divider, z2: 1 }], rooms: [pin('书房', 1, 2)] });
  checkArea(zone, 16);
});

test('257 边闭合轮廓不被截断', () => {
  const points = Array.from({ length: 257 }, (_, i) => {
    const angle = i * 2 * Math.PI / 257;
    return { x: 10 * Math.cos(angle), z: 10 * Math.sin(angle) };
  });
  const [zone] = recognized({ walls: walls(points), rooms: [pin('展厅', 0, 0)] });
  assert.ok(validAreaBoundary(zone.points));
  assert.ok(Math.abs(Math.abs(polygonArea(zone.points)) - polygonArea(points)) < .1);
});

test('多个名称共用一个墙圈、标签位于共边或嵌套区域时不猜测边界', () => {
  for (const { segments, labels } of [
    { segments: walls(square), labels: [pin('起居', 1, 1), pin('餐厅', 3, 1)] },
    { segments: [...walls(square), divider], labels: [pin('共边', 2, 2)] },
    { segments: [...walls(square), ...walls(box(1, 1, 3, 3), 'inner')], labels: [pin('嵌套', 2, 2)] },
  ]) {
    const zones = recognized({ walls: segments, rooms: labels });
    assert.deepEqual(zones.map(({ id, name, x, z, points }) => ({ id, name, x, z, points })),
      labels.map(label => ({ ...label, points: [] })));
  }
});
