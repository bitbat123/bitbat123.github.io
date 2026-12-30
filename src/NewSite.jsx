import React, { useEffect, useState } from 'react';
import AuthPanel from './components/AuthPanel.jsx';
import DeleteAccountDialog from './components/DeleteAccountDialog.jsx';
import FeedbackPanel from './components/FeedbackPanel.jsx';
import AdminManager from './components/AdminManager.jsx';
import TierBadge, { TIER_RANK, TIER_LABEL } from './components/TierBadge.jsx';
import SkinDialog from './components/SkinDialog.jsx';
import { CATEGORIES, SHORT, getGame, readRecent, rememberGame } from './catalog.js';
import { SKINS } from './skins.js';

const ADMIN_USERNAME = 'bitbat';

/** hero 下面的四个快捷方块（设计稿里的 tiles） */
const TILES = [
  { glyph: '◇', title: '塔防对战', sub: 'PathForge · 改路塔防', game: 'pathforge' },
  { glyph: '✦', title: 'AI 对话', sub: '13 个模型可选', game: 'ai' },
  { glyph: '</>', title: '信息学 OJ', sub: '在线评测 · 自动判题', game: 'oj' },
  { glyph: '♟', title: '班主任日常', sub: '带一个班走完六年', game: 'class-teacher' },
];

/**
 * 新版首页（五套 design 皮肤）
 * 结构按 design/index.html：顶栏（品牌 + 分类菜单 + 反馈/聊天室/管理 + 换皮肤）、hero、tiles、分类卡片、皮肤条。
 */
export default function NewSite({
  skin, changeSkin,
  user, guest, isAdmin, tier,
  setUser, setGuest,
  showDelete, setShowDelete,
  showFeedback, setShowFeedback,
  showChat, setShowChat,
  showAdminPanel, setShowAdminPanel,
  logout,
}) {
  const [showSkins, setShowSkins] = useState(false);
  const [recent, setRecent] = useState(readRecent);

  // 从子站顶栏点「反馈」会跳到 /#feedback：登录后自动打开反馈抽屉
  useEffect(() => {
    if (window.location.hash !== '#feedback') return;
    if (user) {
      setShowFeedback(true);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } else if (guest) {
      setGuest(false);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, [user, guest]);

  const loggedIn = !!(user || guest);
  const lockedOf = (g) => !!(g && g.minTier && (TIER_RANK[tier] ?? 5) > (TIER_RANK[g.minTier] ?? 5));

  const goGame = (g) => {
    if (!g) return;
    if (lockedOf(g)) return;
    if (g.action === 'chat') {
      window.location.href = '/games/chat/';
      return;
    }
    if (g.href) {
      rememberGame(g.id);
      window.location.href = g.href;
    }
  };

  const scrollTo = (id) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  // ---------------- 顶栏 ----------------
  const topbar = (
    <header className="top">
      <div className="mark">B</div>
      <div className="site-name">bitbat123.github.io<small>同学们的游戏站</small></div>
      {loggedIn && (
        <nav>
          <button className="on" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>主页</button>
          {CATEGORIES.map((c) => (
            <div className="nav-group" key={c.id}>
              <button type="button" onClick={() => scrollTo(`cat-${c.id}`)}>
                {c.name} <span className="nav-arrow">▾</span>
              </button>
              <div className="nav-menu">
                {c.games.map((id) => {
                  const g = getGame(id);
                  if (!g) return null;
                  return (
                    <button key={id} onClick={() => goGame(g)} title={g.tagline}>
                      {g.name}
                      <small>{SHORT[id] || ''}</small>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <button
            className="nav-hot nav-hot-fb"
            onClick={() => { if (user) setShowFeedback(true); else setGuest(false); }}
            title="反馈与建议"
          >📮 反馈</button>
          <a className="nav-hot nav-hot-chat" href="/games/chat/" title="聊天室">💬 聊天室</a>
          {user && isAdmin && <button onClick={() => setShowAdminPanel(true)}>管理</button>}
        </nav>
      )}
      <div className="top-actions">
        <button className="theme-btn" onClick={() => setShowSkins(true)}>换皮肤</button>
        {user ? (
          <span className="account">
            <span className="account-name">{user.username}</span>
            <TierBadge tier={tier} short size="small" />
            {user.username !== ADMIN_USERNAME && (
              <button className="account-btn" onClick={() => setShowDelete(true)}>注销</button>
            )}
            <button className="account-btn" onClick={logout}>退出</button>
          </span>
        ) : guest ? (
          <span className="account">
            <span className="account-guest">游客 · 仅单机</span>
            <button className="account-btn" onClick={() => setGuest(false)}>去登录</button>
          </span>
        ) : null}
      </div>
    </header>
  );

  // ---------------- 登录页 ----------------
  if (!loggedIn) {
    return (
      <div className="nd">
        <div className="site">
          {topbar}
          <main className="page">
            <div className="hero">
              <div>
                <div className="crumb">WELCOME / SIGN IN</div>
                <h1>下课了，来玩点什么？</h1>
                <p>登录后可以保存记录、解锁联机、用 AI 对话；也可以先免登录逛逛单机游戏。</p>
              </div>
            </div>
            <div className="login-zone">
              <AuthPanel onLogin={(u) => setUser(u)} onGuest={() => setGuest(true)} />
            </div>
          </main>
        </div>
        {showSkins && (
          <SkinDialog skin={skin} onPick={changeSkin} onClose={() => setShowSkins(false)} />
        )}
      </div>
    );
  }

  // ---------------- 首页 ----------------
  const recentGames = recent.map(getGame).filter(Boolean).slice(0, 3);

  return (
    <div className="nd">
      <div className="site">
        {topbar}

        <main className="page">
          <div className="hero">
            <div>
              <div className="crumb">HOME / GAME HUB</div>
              <h1>下课了，来玩点什么？</h1>
            </div>
            <a className="primary-btn" href="/games/pathforge/">继续 PathForge →</a>
          </div>

          <div className="grid">
            {TILES.map((t) => {
              const g = getGame(t.game);
              const locked = lockedOf(g);
              if (locked) {
                return (
                  <div key={t.game} className="paper tile locked" title={`需要更高等级才能使用（当前：${TIER_LABEL[tier] || tier}）`}>
                    <div className="tile-icon">{t.glyph}</div>
                    <strong>{t.title} 🔒</strong>
                    <span>需要更高等级</span>
                  </div>
                );
              }
              return (
                <button key={t.game} className="paper tile" onClick={() => goGame(g)}>
                  <div className="tile-icon">{t.glyph}</div>
                  <strong>{t.title}</strong>
                  <span>{t.sub}</span>
                </button>
              );
            })}
          </div>

          {recentGames.length > 0 && (
            <>
              <div className="section">
                <div>
                  <h2>最近玩过</h2>
                  <p>从上次离开的地方继续。</p>
                </div>
              </div>
              <div className="grid">
                {recentGames.map((g) => (
                  <a key={g.id} className="paper game-card" href={g.href || '#'}>
                    <div className="card-head">
                      <div>
                        <h3>{g.name}</h3>
                        <p>{SHORT[g.id] || ''}</p>
                      </div>
                      <span className="tag">最近玩过</span>
                    </div>
                    <div className="card-doodle">
                      <i className="doodle-line" /><i className="doodle-line" /><i className="doodle-line" />
                    </div>
                    <div className="card-foot">
                      <span>{(g.tags || []).slice(0, 2).join(' · ')}</span>
                      <span className="link">打开 →</span>
                    </div>
                  </a>
                ))}
              </div>
            </>
          )}

          <div className="section" id="catalog">
            <div>
              <h2>按类型找游戏</h2>
            </div>
          </div>
          <div className="grid">
            {CATEGORIES.map((c) => (
              <article className="paper category" id={`cat-${c.id}`} key={c.id}>
                <div className="category-head">
                  <div>
                    <h3>{c.name}</h3>
                    <p>{c.desc}</p>
                  </div>
                  <span className="tag">{c.games.length} 个游戏</span>
                </div>
                <div className="category-games">
                  {c.games.map((id) => {
                    const g = getGame(id);
                    if (!g) return null;
                    const locked = lockedOf(g);
                    return (
                      <button
                        key={id}
                        className={`category-game ${locked ? 'locked' : ''}`}
                        onClick={() => goGame(g)}
                        title={locked ? `需要${TIER_LABEL[g.minTier] || g.minTier}及以上等级` : g.tagline}
                      >
                        <b>{g.name}{locked ? ' 🔒' : ''}</b>
                        <span>{SHORT[id] || ''}</span>
                      </button>
                    );
                  })}
                </div>
              </article>
            ))}
          </div>

          <div className="section">
            <div>
              <h2>换一套心情</h2>
            </div>
          </div>
          <div className="paper theme-strip">
            <div className="themes six">
              {SKINS.map((s) => (
                <button
                  key={s.id}
                  className={`swatch ${skin === s.id ? 'on' : ''}`}
                  onClick={() => changeSkin(s.id)}
                >
                  <div className="swatch-color" style={{ background: s.color }} />
                  <strong>{s.name}</strong>
                  <small>{s.desc}</small>
                </button>
              ))}
            </div>
          </div>
        </main>

        <footer className="home-foot">© 中预三班 · 由Bitbat搭建</footer>
      </div>

      {showSkins && (
        <SkinDialog skin={skin} onPick={changeSkin} onClose={() => setShowSkins(false)} />
      )}

      {showDelete && user && (
        <DeleteAccountDialog
          username={user.username}
          onCancel={() => setShowDelete(false)}
          onDone={() => { logout(); setShowDelete(false); }}
        />
      )}

      {user && isAdmin && showAdminPanel && (
        <div className="admin-modal" onClick={() => setShowAdminPanel(false)}>
          <div className="admin-modal-body" onClick={(e) => e.stopPropagation()}>
            <div className="am-head">
              <h2>🛠 管理面板</h2>
              <button className="tb-btn" onClick={() => setShowAdminPanel(false)}>关闭</button>
            </div>
            <div className="am-scroll">
              <AdminManager me={user.username} />
            </div>
          </div>
        </div>
      )}

      {user && (
        <FeedbackPanel
          game="home"
          me={user.username}
          isAdmin={isAdmin}
          open={showFeedback}
          onClose={() => setShowFeedback(false)}
        />
      )}

    </div>
  );
}
