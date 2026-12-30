// Storage type remains switch. The ability to heat water is a policy, not a new v5 type.
const heater = {
  category: 'appliances', type: 'switch', family: 'water-heater', mount: 'wall', icon: '♨',
  domains: ['water_heater', 'switch', 'input_boolean'], batchControl: false, useModelTitle: true,
};

export const waterHeaters = [
  { id: 'gas-water-heater', name: '燃气热水器', ...heater, height: 1.6,
    bounds: [-.275, .275], detail: '墙装 · 宽 42 × 高 55 cm · 顶部排烟管' },
  { id: 'electric-water-heater', name: '电热水器', ...heater, height: 1.9,
    bounds: [-.43, .35], detail: '墙装 · 直径 42 × 高 78 cm · 储水式' },
  { id: 'horizontal-water-heater', name: '横式电热水器', ...heater, height: 1.9,
    bounds: [-.265, .185], detail: '壁挂扁桶 · 宽 80 × 高 45 × 厚 29 cm' },
];
