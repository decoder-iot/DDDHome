/**
 * Shared 24-unit line-glyph paths and the selectable sensor icon catalog.
 * This module has no imports so presentation validation and every glyph
 * consumer stay in sync without cycles.
 */
export const glyphs = Object.freeze({
  light: 'M8 16c0-3-3-3-3-8a7 7 0 1 1 14 0c0 5-3 5-3 8Z M9 19h6m-5 3h4',
  pendant: 'M12 2v6M4 16l5-8h6l5 8H4ZM9 19a3 3 0 0 0 6 0',
  desk: 'M5 12 8 3h8l3 9H5Zm7 0v9m-5 0h10M16 13v4',
  strip: 'M3 6h18v5H3zM6 15l-2 4m8-4v5m6-5 2 4',
  cover: 'M2 4h20M4 4v16h5L7 14c2-2 3-6 3-10m10 0v16h-5l2-6c-2-2-3-6-3-10',
  sensor: 'M5 13V5a2 2 0 0 1 4 0v8a3.5 3.5 0 1 1-4 0ZM7 8v6M17.5 4c2 2.8 4 5 4 7.8a4 4 0 0 1-8 0c0-2.8 2-5 4-7.8Z',
  binary_sensor: 'M12 2 4 5v6c0 5 5 9 8 11 3-2 8-6 8-11V5zM9 11l2 2 4-4',
  fan: 'M10 11C2 9 10 0 14 3c3 2-1 5-1 7M14 12c6-6 10 5 6 7-3 2-4-3-7-4M11 14c2 8-10 6-9 1 0-3 6-1 8-3M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  climate: 'M3 5h18v10H3zM6 11h12m-10 7-1 3m5-3v3m4-3 1 3',
  thermostat: 'M12 2a10 10 0 1 1 0 20 10 10 0 1 1 0-20M6 12a6 6 0 0 1 12 0m-6 1 3-4m-5 8h4',
  scene: 'M12 2 15 9l7 3-7 3-3 7-3-7-7-3 7-3z',
  power: 'M12 2v10M7 5a9 9 0 1 0 10 0',
  electricity: 'M12 21V10M6.5 10 12 3l5.5 7h-11ZM8 14h8M9.5 18h5',
  gas: 'M12 3c2.6 2.8 5.5 4.6 5.5 8a5.5 5.5 0 0 1-11 0c0-1.7.8-3.2 2-4.6.4 1.5 1.2 2.4 2.5 2.6C10.4 7 11 5 12 3ZM12 17.5a2 2 0 0 0 2-2c0-1.2-1-2-2-3.4-1 1.4-2 2.2-2 3.4a2 2 0 0 0 2 2Z',
  air: 'M4 9h9.5a2.75 2.75 0 1 0-2.75-2.75M4 14h13a3 3 0 1 1-3 3M4 19h6.5',
  water: 'M12 3c3.2 4 6 7.2 6 10.5a6 6 0 0 1-12 0C6 10.2 8.8 7 12 3ZM9.5 14a2.5 2.5 0 0 0 2.5 2.5',
  camera: 'M3 8h11l3-3h2v14h-2l-3-3H3ZM8 5h4M12 12a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0ZM12 12h.01',
  pm25: 'M4 16q4-4 8 0t8 0M6 19q3-3 6 0t6 0M8 9a1.4 1.4 0 1 1 .01 0Zm5-2a1.8 1.8 0 1 1 .01 0Zm5 3a1.2 1.2 0 1 1 .01 0ZM12 3a1.5 1.5 0 1 1 .01 0Z',
  co2: 'M7 16a4 4 0 1 1 .9-7.9A5 5 0 0 1 17.5 9 3.5 3.5 0 1 1 17 16Zm2-11a1.6 1.6 0 1 1 .01 0Zm6 2a2 2 0 1 1 .01 0ZM5 20h14',
  humidity: 'M12 3c3 4 5.5 6.8 5.5 9.8a5.5 5.5 0 0 1-11 0C6.5 9.8 9 7 12 3ZM9.2 13.4a2.8 2.8 0 0 0 2.8 2.8',
  flood: 'M3 13q3-3 6 0t6 0t6 0M3 18q3-3 6 0t6 0t6 0M12 3c1.6 2 3 3.6 3 5.2a3 3 0 0 1-6 0C9 6.6 10.4 5 12 3Z',
  filter: 'M8 3h8v3.5L14 9v8a2 2 0 0 1-4 0V9L8 6.5Zm2 8h4M10 3v3m4-3v3',
  brightness: 'M12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10ZM12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4',
  noise: 'M4 10v4m4-8v12m4-9v6m4-10v14m4-11v8',
  battery: 'M3 9h15v6H3Zm18 2v2M6.5 12h4',
  smoke: 'M6 16a4 4 0 1 1 .9-7.9A5 5 0 0 1 16.5 8.5 3.5 3.5 0 1 1 16 16Zm-1 4q3-2 6 0t6 0',
  motion: 'M12 10a2 2 0 1 1 .01 0Zm0-7a9 9 0 0 1 9 9m-5 0a4 4 0 0 0-4-4m-4 4a8 8 0 0 1 8-8',
  contact: 'M5 4h6v16H5Zm11 6h4v8h-4ZM16 5l4 2',
});

// The selectable catalog for custom sensors; keys mirror `glyphs` above.
export const SENSOR_ICON_CATALOG = Object.freeze([
  Object.freeze({ group: '空气与气候', icons: Object.freeze([
    Object.freeze({ key: 'air', name: '空气' }), Object.freeze({ key: 'pm25', name: 'PM2.5' }),
    Object.freeze({ key: 'co2', name: 'CO₂' }), Object.freeze({ key: 'sensor', name: '温湿度' }),
    Object.freeze({ key: 'humidity', name: '湿度' }), Object.freeze({ key: 'noise', name: '噪音' }),
  ]) }),
  Object.freeze({ group: '水与净水', icons: Object.freeze([
    Object.freeze({ key: 'water', name: '水' }), Object.freeze({ key: 'flood', name: '水浸' }),
    Object.freeze({ key: 'filter', name: '净水' }), Object.freeze({ key: 'battery', name: '电池' }),
  ]) }),
  Object.freeze({ group: '光与电', icons: Object.freeze([
    Object.freeze({ key: 'brightness', name: '照度' }), Object.freeze({ key: 'electricity', name: '电费' }),
    Object.freeze({ key: 'power', name: '功率' }),
  ]) }),
  Object.freeze({ group: '安防', icons: Object.freeze([
    Object.freeze({ key: 'smoke', name: '烟雾' }), Object.freeze({ key: 'gas', name: '燃气' }),
    Object.freeze({ key: 'motion', name: '人体' }), Object.freeze({ key: 'contact', name: '门磁' }),
    Object.freeze({ key: 'camera', name: '摄像头' }), Object.freeze({ key: 'binary_sensor', name: '状态' }),
  ]) }),
  Object.freeze({ group: '其它', icons: Object.freeze([
    Object.freeze({ key: 'light', name: '灯' }), Object.freeze({ key: 'fan', name: '风扇' }),
    Object.freeze({ key: 'cover', name: '窗帘' }), Object.freeze({ key: 'climate', name: '空调' }),
    Object.freeze({ key: 'thermostat', name: '温控' }), Object.freeze({ key: 'scene', name: '场景' }),
  ]) }),
]);

// Every glyph key the picker and layout validation accept.
export const SENSOR_ICON_KEYS = Object.freeze((() => {
  const keys = new Set(Object.keys(glyphs));
  for (const section of SENSOR_ICON_CATALOG) for (const icon of section.icons) keys.add(icon.key);
  return keys;
})());
