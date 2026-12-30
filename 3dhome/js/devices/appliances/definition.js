export const ceilingAppliances = [
  { id: 'bath-heater', name: '浴霸', category: 'appliances', type: 'switch', mount: 'ceiling', icon: '▤',
    bounds: [-.095, 0], detail: '顶装 · 60 × 30 cm' },
];

export const appliances = [
  { id: 'air-purifier', name: '空气净化器', category: 'appliances', type: 'fan', mount: 'floor', height: 0, icon: '▧',
    bounds: [0, .64], detail: '落地 · 高 64 cm' },
  { id: 'exhaust-fan', name: '换气扇', category: 'appliances', type: 'fan', mount: 'ceiling', icon: '✣',
    bounds: [-.07, 0], detail: '顶装 · 边长 30 cm' },
  { id: 'smart-plug', name: '智能插座', category: 'appliances', type: 'switch', mount: 'wall', height: .3, icon: '⏻',
    bounds: [-.043, .043], detail: '墙装 · 86 型' },
  { id: 'camera', name: '摄像头', category: 'appliances', type: 'camera', mount: 'wall', height: 1.9, icon: '⦿',
    bounds: [-.042, .042], detail: '墙装 · 高 19 cm · 快照卡片' },
  { id: 'water-purifier', name: '净水器', category: 'appliances', type: 'switch', mount: 'floor', height: 0, icon: '◆',
    bounds: [0, .434], detail: '台面/落地 · 高 43 cm · TDS + 滤芯' },
];
