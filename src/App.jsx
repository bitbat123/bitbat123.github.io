import React, { useEffect, useState } from 'react';
import { callAuth, getToken, clearToken, saveUser } from './cloud.js';
import { readSkin, applySkin } from './skins.js';
import NewSite from './NewSite.jsx';
import ClassicSite from './ClassicSite.jsx';

/**
 * 主页入口
 * - 五套 design 皮肤（NewSite）+ 第六套「原版」旧首页（ClassicSite）
 * - 登录 / 游客 / 管理员 / 点数 / 反馈 / 聊天室 等状态在这里统一管理
 */
export default function App() {
  const [skin, setSkin] = useState(readSkin);
  const [user, setUser] = useState(null);      // { username } | null
  // 游客状态放进 sessionStorage：换皮肤会刷新一次页面，刷新后别把游客踢回登录页
  const [guest, setGuestRaw] = useState(() => {
    try { return sessionStorage.getItem('hub-guest') === '1'; } catch { return false; }
  });
  const setGuest = (v) => {
    setGuestRaw(v);
    try {
      if (v) sessionStorage.setItem('hub-guest', '1');
      else sessionStorage.removeItem('hub-guest');
    } catch { /* 忽略 */ }
  };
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

  const changeSkin = (id) => {
    if (id === skin) return;
    applySkin(id);
    setSkin(id);
    // classic 需要加载 ui-studio，其它皮肤要卸掉它的全局样式 —— 刷新最稳
    window.location.reload();
  };

  if (checking) {
    return <div style={{ padding: 48, textAlign: 'center' }}>加载中…</div>;
  }

  const ctx = {
    skin, changeSkin,
    user, guest, isAdmin, tier,
    setUser, setGuest,
    showDelete, setShowDelete,
    showFeedback, setShowFeedback,
    showChat, setShowChat,
    showAdminPanel, setShowAdminPanel,
    logout,
  };

  if (skin === 'classic') return <ClassicSite {...ctx} />;
  return <NewSite {...ctx} />;
}
