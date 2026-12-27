// 主页分类（设计稿 design/README.md 的分类规划）
// 聊天室 / 自制游戏 不在 games.js 的 GAMES 里（GAMES 是旧首页的卡片清单），这里补齐。
import { GAMES } from './games.js';

export const EXTRA_GAMES = {
  chat: {
    id: 'chat', name: '聊天室', icon: '💬',
    tagline: '公共频道、私聊，和同学说两句。',
    href: null, action: 'chat',
  },
  'custom-games': {
    id: 'custom-games', name: '自制游戏', icon: '🧪',
    tagline: '大家用 HTML 做的小游戏都在这里。',
    href: '/games/custom-games/#/browse',
  },
};

export const ALL_GAMES = [...GAMES, EXTRA_GAMES.chat, EXTRA_GAMES['custom-games']];

export function getGame(id) {
  return ALL_GAMES.find((g) => g.id === id) || null;
}

/** 分类卡片里的一行小字 */
export const SHORT = {
  gomoku: '棋盘对战',
  racing: '跑出最快圈速',
  'bomb-contest': '多人乱斗',
  pathforge: '改路塔防',
  'class-teacher': '班级日常',
  ai: '问 AI 问题',
  chat: '在线聊天',
  metro: '画线路地图',
  'custom-games': '看看同学作品',
  oj: '在线评测',
};

export const CATEGORIES = [
  {
    id: 'cpp', name: 'C++代码大战',
    desc: '三个小游戏，轮流挑战同学的分数。',
    games: ['gomoku', 'racing', 'bomb-contest'],
  },
  {
    id: 'strategy', name: '策略与模拟',
    desc: '动脑规划，也看看自己能不能带好一个班。',
    games: ['pathforge', 'class-teacher'],
  },
  {
    id: 'social', name: 'AI 与聊天室',
    desc: '问问题、聊两句，和同学保持联系。',
    games: ['ai', 'chat'],
  },
  {
    id: 'creative', name: '创作工具',
    desc: '自己画地图，自己做点好玩的东西。',
    games: ['metro', 'custom-games'],
  },
  {
    id: 'learn', name: '学习与评测',
    desc: '写代码、交题目、看排名。',
    games: ['oj'],
  },
];

/** 最近玩过（存在本地，只记 id） */
export const RECENT_KEY = 'hub-recent-games';

export function readRecent() {
  try {
    const arr = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    if (Array.isArray(arr)) return arr.filter((x) => typeof x === 'string');
  } catch { /* 忽略 */ }
  return [];
}

export function rememberGame(id) {
  try {
    const arr = readRecent().filter((x) => x !== id);
    arr.unshift(id);
    localStorage.setItem(RECENT_KEY, JSON.stringify(arr.slice(0, 8)));
  } catch { /* 忽略 */ }
}
