// 六套设计风格（皮肤）
// 前五套来自 design/ 的设计稿：纸张 / 夜猫子 / 莓果 / 草地 / 街机厅
// 第六套「原版」= 改造前的旧首页设计
export const SKINS = [
  { id: 'paper', name: '纸张', desc: '温和 · 默认', color: '#f5f2e9' },
  { id: 'night', name: '夜猫子', desc: '安静 · 夜间', color: '#17202a' },
  { id: 'berry', name: '莓果', desc: '轻快 · 柔和', color: '#f7eaf0' },
  { id: 'lime', name: '草地', desc: '清新 · 活泼', color: '#eaf1dc' },
  { id: 'arcade', name: '街机厅', desc: '热闹 · 游戏', color: '#211d37' },
  { id: 'classic', name: '原版', desc: '深色 · 老首页', color: '#0b1020' },
];

export const SKIN_KEY = 'school-game-skin';

export function readSkin() {
  try {
    const v = localStorage.getItem(SKIN_KEY);
    if (v && SKINS.some((s) => s.id === v)) return v;
  } catch { /* localStorage 不可用时用默认 */ }
  return 'paper';
}

/** 写入并应用皮肤（只改 html[data-theme] + localStorage；classic 需要刷新才会加载 ui-studio） */
export function applySkin(id) {
  document.documentElement.setAttribute('data-theme', id);
  try { localStorage.setItem(SKIN_KEY, id); } catch { /* 忽略 */ }
}
