export const sensors = [
  { id: 'temperature-sensor', name: '温湿度传感器', category: 'sensors', type: 'sensor', height: 1.5, icon: '°',
    aliases: ['temperature-sensor-oak'], bounds: [-.046, .046], detail: '宽度 14 cm' },
  { id: 'motion-sensor', name: '人体传感器', category: 'sensors', type: 'binary_sensor', height: 2.2, icon: '◔',
    bounds: [-.048, .048], detail: '宽度 9.6 cm' },
  { id: 'contact-sensor', name: '门磁传感器', category: 'sensors', type: 'binary_sensor', height: 2, icon: '▯',
    bounds: [-.045, .045], detail: '高度 9 cm' },
  { id: 'smoke-sensor', name: '烟雾传感器', category: 'sensors', type: 'binary_sensor', mount: 'ceiling', icon: '◌',
    bounds: [-.062, 0], detail: '直径 16 cm' },
  { id: 'electricity-meter', name: '电费', category: 'sensors', type: 'sensor', height: 1.5, icon: '⚡',
    bounds: [-.057, .052], detail: '墙装 · 17 × 10 cm · 多指标' },
  { id: 'gas-meter', name: '燃气费', category: 'sensors', type: 'sensor', height: 1.5, icon: '⚱',
    bounds: [-.057, .057], detail: '墙装 · 16 × 11 cm · 解析账单属性' },
  { id: 'air-quality-monitor', name: '空气质量', category: 'sensors', type: 'sensor', height: 1.5, icon: '≋',
    bounds: [-.048, .048], detail: '墙装 · 9 cm 见方 · 多指标' },
];

export const environmentSensors = [
  { id: 'gas-safety-sensor', name: '燃气安全', category: 'sensors', type: 'sensor', height: 1.5, icon: '⌁',
    bounds: [-.05, .05], detail: '墙装 · 10 cm 见方 · 浓度 + 状态' },
  { id: 'water-leak-sensor', name: '水浸传感器', category: 'sensors', type: 'binary_sensor', mount: 'floor', height: 0, icon: '≈',
    bounds: [0, .024], detail: '落地 · 直径 7 cm' },
  { id: 'climate-sensor', name: '温湿度一体', category: 'sensors', type: 'sensor', height: 1.5, icon: '∋',
    bounds: [-.045, .045], detail: '墙装 · 13 × 9 cm · 温度 + 湿度' },
];
