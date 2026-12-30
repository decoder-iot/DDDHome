export const lights = [
  { id: 'ceiling-light', name: '吸顶灯', category: 'lighting', type: 'light', mount: 'ceiling', icon: '◉',
    lightShape: 'point', card: 'ceiling', bounds: [-.09, 0], detail: '边长 56 cm' },
  { id: 'downlight', name: '筒灯', category: 'lighting', type: 'light', mount: 'ceiling', icon: '◎',
    lightShape: 'point', card: 'spot', bounds: [-.055, 0], detail: '直径 16 cm' },
  { id: 'pendant-light', name: '吊灯', category: 'lighting', type: 'light', mount: 'ceiling', icon: '♧',
    aliases: ['pendant-light-oak'], lightShape: 'point', card: 'light', bounds: [-.71, 0], detail: '直径 56 cm' },
  { id: 'light-strip', name: '灯带', category: 'lighting', type: 'light', mount: 'ceiling', icon: '━',
    lightShape: 'line', card: 'strip', bounds: [-.053, 0], detail: '长度 100 cm' },
  { id: 'table-lamp', name: '台灯', category: 'lighting', type: 'light', mount: 'floor', height: .75, lightY: .28, icon: '☀',
    lightShape: 'point', card: 'table-lamp', bounds: [0, .45], detail: '桌面 · 高 45 cm · 灯罩直径 22 cm' },
];
