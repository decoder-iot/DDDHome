// Media players and robot vacuums keep their HA domain as the primary type.
// They are white-shell appliances with no batch power control: a TV or speaker
// must never be switched off by a room-level lighting/all-off action.
const mediaPlayer = {
  category: 'appliances', type: 'media_player', mount: 'floor',
  domains: ['media_player'], batchControl: false, useModelTitle: true,
};

export const mediaAppliances = [
  { id: 'monitor-tv', name: '显示器/电视', ...mediaPlayer, height: .75,
    bounds: [0, .64], detail: '桌面/壁挂 · 宽 96 × 高 64 cm · 底边离地' },
  { id: 'smart-speaker', name: '智能音箱', ...mediaPlayer, height: .75,
    bounds: [0, .32], detail: '桌面 · 直径 18 × 高 32 cm · 顶部幻彩灯环' },
  { id: 'robot-vacuum', name: '扫地机器人', category: 'appliances', type: 'vacuum', mount: 'floor',
    height: 0, icon: '◍', domains: ['vacuum'], batchControl: false, useModelTitle: true,
    bounds: [0, .115], detail: '落地 · 直径 35 × 高 12 cm（含 LDS 塔）' },
];
