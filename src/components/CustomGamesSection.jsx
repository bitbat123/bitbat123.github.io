import React from 'react';

/**
 * 自制游戏区：主页上的两个入口
 * - 制作游戏（只有管理员能看到；普通用户看到「查看」）
 * - 查看所有自制游戏
 * 两个入口都指向 /class-sim/custom-games/ 这个单页应用，用 hash 切换视图。
 */
const BASE = '/class-sim/custom-games/';

export default function CustomGamesSection({ isAdmin }) {
  return (
    <section className="custom-games-section">
      <h2 className="section-title">🧪 自制游戏</h2>
      <div className="custom-games-grid">
        {isAdmin && (
          <a className="cg-entry build" href={`${BASE}#/build`}>
            <div className="cg-entry-icon">🛠</div>
            <div className="cg-entry-body">
              <h3>制作游戏</h3>
              <p>粘贴一段 HTML，就能把它变成一个能玩的游戏，发布到游戏库。</p>
            </div>
            <span className="cg-entry-go">开始制作 ›</span>
          </a>
        )}

        <a className="cg-entry browse" href={`${BASE}#/browse`}>
          <div className="cg-entry-icon">🎮</div>
          <div className="cg-entry-body">
            <h3>查看所有自制游戏</h3>
            <p>大家用 HTML 做的小游戏都在这里，点开就能玩。</p>
          </div>
          <span className="cg-entry-go">进入游戏库 ›</span>
        </a>
      </div>
    </section>
  );
}
