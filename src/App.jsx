import React, { useEffect, useState } from 'react';
import { GAMES } from './games.js';
import AuthPanel from './components/AuthPanel.jsx';
import AdminPanel from './components/AdminPanel.jsx';
import MemberList from './components/MemberList.jsx';
import DeleteAccountDialog from './components/DeleteAccountDialog.jsx';
import ChatSidebar from './components/ChatSidebar.jsx';
import FeedbackPanel from './components/FeedbackPanel.jsx';
import AdminManager from './components/AdminManager.jsx';
import CustomGamesSection from './components/CustomGamesSection.jsx';
import TierBadge, { TIER_RANK, TIER_LABEL } from './components/TierBadge.jsx';
import { callAuth, getToken, clearToken, saveUser } from './cloud.js';

// 管理员用户名（与云函数中的常量保持一致）
const ADMIN_USERNAME = 'bitbat';

/**
 * 首页流程：
 * - 默认先显示登录页（登录 / 注册 / 免登录游玩）；
 * - 登录成功（或选择免登录游玩）后进入游戏列表；
 * - 游客只能玩单机，登录用户以后可解锁联机。
 */
export default function App() {
  const [user, setUser] = useState(null);      // { username } | null
  const [guest, setGuest] = useState(false);   // 是否选择了免登录游玩
  const [checking, setChecking] = useState(true);
  const [showDelete, setShowDelete] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [tier, setTier] = useState('bronze');
  const [showFeedback, setShowFeedback] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [showAdminPanel, setShowAdminPanel] = useState(false);

  // 启动时用本地令牌恢复会话，恢复成功则直接进入游戏列表
  useEffect(() => {
    const token = getToken();
    if (!token) { setChecking(false); return; }
    callAuth('session', { token })
      .then((r) => { if (r.ok) { setUser({ username: r.username }); saveUser(r.username); } else clearToken(); })
      .catch(() => clearToken())
      .finally(() => setChecking(false));
  }, []);

  // 登录后查询管理员身份（审核 / 反馈管理入口依赖它）
  useEffect(() => {
    if (!user) { setIsAdmin(false); return; }
    callAuth('adminWhoAmI', {})
      .then((r) => setIsAdmin(!!(r && r.ok && r.isAdmin)))
      .catch(() => setIsAdmin(false));
    callAuth('tierGet', {})
      .then((r) => { if (r.ok && r.tier) setTier(r.tier); })
      .catch(() => {});
  }, [user]);

  const logout = () => { clearToken(); saveUser(''); setUser(null); setGuest(false); setIsAdmin(false); };

  if (checking) {
    return <div className="home"><p className="muted center">加载中…</p></div>;
  }

  // 未登录且未选择游客：显示登录页
  if (!user && !guest) {
    return (
      <div className="home">
        <header className="home-hero">
          <div className="home-logo">🎮</div>
          <h1>中预三班游戏&amp;工具盒</h1>
        </header>
        <AuthPanel
          onLogin={(u) => setUser(u)}
          onGuest={() => setGuest(true)}
        />

      <footer className="home-foot">© 中预三班 · 由Bitbat搭建</footer>
      </div>
    );
  }

  // 已登录或游客：显示游戏列表
  // 已登录或游客：顶栏 + 游戏网格
  return (
    <div className="home">
      {/* 顶栏：账号 / 管理入口 / 快捷按钮 全放这里 */}
      <header className="topbar-rich">
        <div className="tb-brand">
          <span className="tb-logo">🎮</span>
          <div>
            <div className="tb-title">中预三班游戏&amp;工具盒</div>
            <div className="tb-sub">游戏 · 工具 · 学习</div>
          </div>
        </div>

        <nav className="tb-actions">
          {user && (
            <button className="tb-btn" onClick={() => setShowFeedback(true)} title="反馈与建议">
              📮 反馈
            </button>
          )}
          {user && (
            <button className="tb-btn" onClick={() => setShowChat(true)} title="聊天室">
              💬 聊天室
            </button>
          )}
          {user && isAdmin && (
            <button
              className={`tb-btn admin ${showAdminPanel ? 'on' : ''}`}
              onClick={() => setShowAdminPanel((v) => !v)}
              title="管理面板"
            >
              🛠 管理
            </button>
          )}
          <button
            className="tb-btn"
            onClick={() => window.HubUI && window.HubUI.open()}
            title="外观工坊（Alt+T）"
          >
            🎨 外观
          </button>
        </nav>

        <div className="tb-account">
          {user ? (
            <>
              <span className="tb-user">
                {user.username} <TierBadge tier={tier} short size="small" />
              </span>
              {user.username !== ADMIN_USERNAME && (
                <button className="tb-btn danger" onClick={() => setShowDelete(true)}>注销</button>
              )}
              <button className="tb-btn" onClick={logout}>退出</button>
            </>
          ) : (
            <>
              <span className="tb-guest">游客：仅可玩单机</span>
              <button className="tb-btn" onClick={() => setGuest(false)}>去登录</button>
            </>
          )}
        </div>
      </header>

      {showDelete && user && (
        <DeleteAccountDialog
          username={user.username}
          onCancel={() => setShowDelete(false)}
          onDone={() => { clearToken(); setUser(null); setGuest(false); setShowDelete(false); }}
        />
      )}

      {/* 管理面板：点顶栏按钮打开 */}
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

      {/* KPI 概览 */}
      <div className="hub-kpi">
        <div className="kpi-card">
          <div className="kpi-label">可用工具</div>
          <div className="kpi-value">{GAMES.length}<small> 个</small></div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">当前身份</div>
          <div className="kpi-value" style={{ fontSize: 16 }}>
            <TierBadge tier={tier} short size="small" />
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">自定义外观</div>
          <div className="kpi-value" style={{ fontSize: 16 }}>
            <span className="kpi-dot" style={{ background: 'var(--ui-accent, #8b5cf6)' }} />
            可实时调整
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">快捷键</div>
          <div className="kpi-value" style={{ fontSize: 14, fontWeight: 600 }}>Alt + T</div>
        </div>
      </div>

      {/* 中间：游戏网格（最大区域） */}
      <main className="home-grid home-grid-wide">
        {GAMES.map((g) => {
          const locked = g.minTier && (TIER_RANK[tier] ?? 5) > (TIER_RANK[g.minTier] ?? 5);
          if (locked) {
            return (
              <div key={g.id} className="game-card locked" title={g.lockHint || `需要${g.minTier}及以上等级`}>
                <div className="gc-icon">{g.icon}</div>
                <div className="gc-body">
                  <h2>{g.name} 🔒</h2>
                  <p>{g.lockHint || `需要更高等级才能使用（当前：${TIER_LABEL[tier] || tier}）`}</p>
                  <div className="gc-tags">
                    {g.tags.map((t) => (<span key={t} className="gc-tag">{t}</span>))}
                  </div>
                </div>
                <span className="gc-go">不可用</span>
              </div>
            );
          }
          return (
          <a key={g.id} className="game-card" href={g.href}>
            <div className="gc-icon">{g.icon}</div>
            <div className="gc-body">
              <h2>{g.name}</h2>
              <p>{g.tagline}</p>
              <div className="gc-tags">
                {g.tags.map((t) => (
                  <span key={t} className="gc-tag">{t}</span>
                ))}
                {g.multiplayer && <span className="gc-tag mp">联机（需登录）</span>}
              </div>
              {g.legacy && (
                <span
                  className="gc-legacy"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); window.location.href = g.legacy; }}
                  title="旧地址仍然可用"
                >旧地址</span>
              )}
            </div>
            <span className="gc-go">开始 ›</span>
          </a>
          );
        })}

        {/* 自制游戏库入口 */}
        <a className="game-card" href="/games/custom-games/#/browse">
          <div className="gc-icon">🧪</div>
          <div className="gc-body">
            <h2>自制游戏库</h2>
            <p>大家用 HTML 做的小游戏都在这里，点开就能玩。</p>
            <div className="gc-tags">
              <span className="gc-tag">社区作品</span>
            </div>
          </div>
          <span className="gc-go">进入 ›</span>
        </a>

        <div className="game-card placeholder">
          <div className="gc-icon">🧩</div>
          <div className="gc-body">
            <h2>更多游戏即将上线</h2>
            <p>敬请期待新的游戏与工具。</p>
          </div>
        </div>
      </main>

      {user && (
        <FeedbackPanel
          game="home"
          me={user.username}
          isAdmin={isAdmin}
          open={showFeedback}
          onClose={() => setShowFeedback(false)}
        />
      )}

      {user && (
        <ChatSidebar
          me={user.username}
          open={showChat}
          onClose={() => setShowChat(false)}
        />
      )}

      <footer className="home-foot">© 中预三班 · 由Bitbat搭建</footer>
    </div>
  );
}
