import React from 'react';

/** 七档用户徽章 */
export const TIER_LABEL = {
  super: '超级管理员',
  advanced: '高级管理员',
  admin: '管理员',
  gold: '黄金用户',
  silver: '白银用户',
  bronze: '青铜用户',
  brown: '棕名',
};

export const TIER_COLOR = {
  super: '#fbbf24',
  advanced: '#f97316',
  admin: '#a855f7',
  gold: '#eab308',
  silver: '#cbd5e1',
  bronze: '#d97706',
  brown: '#78716c',
};

/** 徽章用的小尺寸 */
export const TIER_SHORT = {
  super: '超管',
  advanced: '高管',
  admin: '管理',
  gold: '黄金',
  silver: '白银',
  bronze: '青铜',
  brown: '棕名',
};

/** 等级排序（数字越小越高） */
export const TIER_RANK = {
  super: 0, advanced: 1, admin: 2, gold: 3, silver: 4, bronze: 5, brown: 6,
};

/** 等级徽章组件 */
export default function TierBadge({ tier, short = false, size = 'normal' }) {
  const t = tier || 'bronze';
  const color = TIER_COLOR[t] || TIER_COLOR.bronze;
  const text = short ? (TIER_SHORT[t] || t) : (TIER_LABEL[t] || t);
  return (
    <span
      className={`tier-badge ${size === 'small' ? 'sm' : ''}`}
      style={{
        background: `${color}2e`,
        color,
        borderColor: `${color}66`,
      }}
    >
      {text}
    </span>
  );
}
