/* ============================================================
   全站共享顶栏
   在任意子站 index.html 里引入：<script src="/hub-nav.js" defer></script>
   - 与首页（/）同一套外观：品牌 + 主页 + 五个分类（平铺） + 分类菜单
   - 皮肤跟随 localStorage['school-game-skin']（首页换皮肤后这里同步）
   - 首页自身有 React 顶栏，脚本在 / 下自动跳过
   ============================================================ */
(function () {
  'use strict';

  // 首页（根路径）自带 React 顶栏，不重复插入
  if (location.pathname === '/' || location.pathname === '/index.html') return;
  if (document.getElementById('hub-topbar')) return;

  var CATS = [
    {
      id: 'cpp', name: 'C++代码大战',
      items: [['五子棋', '/games/gomoku/'], ['赛车', '/games/racing/'], ['炸弹人大赛', '/games/bomb-contest/']],
    },
    {
      id: 'strategy', name: '策略与模拟',
      items: [['PathForge', '/games/pathforge/'], ['班主任模拟器', '/class-sim/']],
    },
    {
      id: 'social', name: 'AI 与聊天室',
      items: [['AI 对话', '/games/ai/'], ['聊天室', '/games/chat/']],
    },
    {
      id: 'creative', name: '创作工具',
      items: [['地铁设计器', '/games/metro/'], ['自制游戏', '/games/custom-games/']],
    },
    {
      id: 'learn', name: '学习与评测',
      items: [['信息学 OJ', '/oj/']],
    },
  ];

  var skin = 'paper';
  try {
    var saved = localStorage.getItem('school-game-skin');
    if (saved === 'paper' || saved === 'night' || saved === 'berry' || saved === 'lime' || saved === 'arcade') skin = saved;
  } catch (e) { /* 忽略 */ }

  var css = [
    '#hub-topbar{position:fixed;left:0;right:0;top:0;z-index:2147480000;height:56px;display:flex;align-items:center;gap:14px;padding:0 clamp(12px,3vw,32px);background:var(--paper);border-bottom:1px solid var(--line);color:var(--ink);font:14px/1.4 "Noto Sans SC","PingFang SC","Microsoft YaHei",system-ui,sans-serif;box-sizing:border-box;}',
    '#hub-topbar *{box-sizing:border-box;}',
    '#hub-topbar a{color:inherit;text-decoration:none;}',
    '#hub-topbar .hub-brand{display:flex;align-items:center;gap:8px;font-weight:850;font-size:15px;white-space:nowrap;flex:none;}',
    '#hub-topbar .hub-mark{width:32px;height:32px;border-radius:9px;background:var(--accent);color:var(--paper);display:grid;place-items:center;font-weight:900;font-size:15px;transform:rotate(-4deg);}',
    '#hub-topbar .hub-brand small{display:block;font-size:10px;color:var(--muted);font-weight:500;}',
    '#hub-topbar .hub-nav{display:flex;align-items:center;gap:2px;margin-left:10px;min-width:0;}',
    '#hub-topbar .hub-item{position:relative;display:flex;align-items:center;}',
    '#hub-topbar .hub-item > a{padding:7px 9px;border-radius:8px;color:var(--muted);font-size:13px;white-space:nowrap;display:flex;align-items:center;gap:3px;}',
    '#hub-topbar .hub-item > a:hover,#hub-topbar .hub-item:focus-within > a{background:var(--soft);color:var(--accent);}',
    '#hub-topbar .hub-arrow{font-size:10px;}',
    '#hub-topbar .hub-menu{position:absolute;top:calc(100% + 4px);left:0;min-width:170px;padding:6px;background:var(--paper);border:1px solid var(--line);border-radius:10px;box-shadow:0 10px 26px rgba(75,59,38,.16);display:none;z-index:5;}',
    '#hub-topbar .hub-item:hover .hub-menu,#hub-topbar .hub-item:focus-within .hub-menu{display:grid;gap:2px;}',
    '#hub-topbar .hub-menu a{display:block;padding:7px 9px;border-radius:7px;font-size:13px;color:var(--ink);}',
    '#hub-topbar .hub-menu a:hover{background:var(--soft);color:var(--accent);}',
    '#hub-topbar .hub-menu small{display:block;color:var(--muted);font-size:10px;}',
    '#hub-topbar .hub-home{margin-left:auto;padding:6px 10px;border:1px solid var(--line);border-radius:8px;font-size:12px;color:var(--muted);white-space:nowrap;flex:none;}',
    '#hub-topbar .hub-home:hover{border-color:var(--accent);color:var(--accent);}',
    /* 显眼的「反馈」「聊天室」 */
    '#hub-topbar .hub-hot{display:inline-flex;align-items:center;gap:4px;padding:6px 12px;border-radius:999px;font-size:13px;font-weight:750;white-space:nowrap;text-decoration:none;margin-left:4px;}',
    '#hub-topbar .hub-hot-fb{border:1px solid var(--accent);color:var(--accent);background:var(--soft);}',
    '#hub-topbar .hub-hot-fb:hover{background:var(--accent);color:var(--paper);}',
    '#hub-topbar .hub-hot-chat{border:1px solid var(--accent);background:var(--accent);color:var(--paper);}',
    '#hub-topbar .hub-hot-chat:hover{filter:brightness(1.08);}',
    '#hub-topbar[data-theme="paper"]{--paper:#fffdf7;--ink:#302d28;--muted:#81796b;--line:#d9d1c2;--accent:#d7653e;--soft:#f8e2d8;}',
    '#hub-topbar[data-theme="night"]{--paper:#202d38;--ink:#edf2ee;--muted:#a7b7b3;--line:#40525b;--accent:#f18c68;--soft:#4b332f;}',
    '#hub-topbar[data-theme="berry"]{--paper:#fffafd;--ink:#432b3b;--muted:#967488;--line:#e3c5d3;--accent:#c95678;--soft:#f7dce5;}',
    '#hub-topbar[data-theme="lime"]{--paper:#fcfff6;--ink:#27352a;--muted:#6d806d;--line:#c8d9ba;--accent:#df7d32;--soft:#f8e5d0;}',
    '#hub-topbar[data-theme="arcade"]{--paper:#2c2747;--ink:#f8f0ff;--muted:#b7abd1;--line:#554a79;--accent:#ffcb54;--soft:#574a50;}',
    'html.hub-topbar-on body{padding-top:56px !important;}',
    /* 固定 100vh 的页面：扣掉顶栏高度，避免多出一截滚动 */
    'html.hub-topbar-on .chat-app{height:calc(100vh - 56px) !important;height:calc(100dvh - 56px) !important;}',
    'html.hub-topbar-on .wx-app{height:calc(100vh - 56px) !important;}',
    'html.hub-topbar-on .metro-app{height:calc(100vh - 56px) !important;}',
    'html.hub-topbar-on .cg-play{height:calc(100vh - 56px) !important;}',
    'html.hub-topbar-on .cg-app{min-height:calc(100vh - 56px) !important;}',
    'html.hub-topbar-on .setup{min-height:calc(100vh - 56px) !important;}',
    '@media (max-width:760px){#hub-topbar{gap:8px;padding:0 10px;overflow-x:auto;}#hub-topbar .hub-brand small{display:none;}#hub-topbar .hub-nav{margin-left:0;}#hub-topbar .hub-home{display:none;}}',
  ].join('');

  var style = document.createElement('style');
  style.id = 'hub-topbar-style';
  style.textContent = css;
  document.head.appendChild(style);

  var nav = CATS.map(function (c) {
    var menu = c.items.map(function (it) {
      return '<a href="' + it[1] + '">' + it[0] + '</a>';
    }).join('');
    return '<div class="hub-item"><a href="/#cat-' + c.id + '">' + c.name
      + ' <span class="hub-arrow">▾</span></a><div class="hub-menu">' + menu + '</div></div>';
  }).join('');

  var hot = '<a class="hub-hot hub-hot-fb" href="/#feedback" title="反馈与建议">📮 反馈</a>'
    + '<a class="hub-hot hub-hot-chat" href="/games/chat/" title="聊天室">💬 聊天室</a>';

  var bar = document.createElement('div');
  bar.id = 'hub-topbar';
  bar.setAttribute('data-theme', skin);
  bar.innerHTML = '<a class="hub-brand" href="/"><span class="hub-mark">B</span>'
    + '<span>bitbat123.github.io<small>同学们的游戏站</small></span></a>'
    + '<nav class="hub-nav"><div class="hub-item"><a href="/">主页</a></div>' + nav + hot + '</nav>'
    + '<a class="hub-home" href="/#catalog">游戏目录</a>';

  function mount() {
    document.body.insertBefore(bar, document.body.firstChild);
    document.documentElement.classList.add('hub-topbar-on');
  }
  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount);
})();
