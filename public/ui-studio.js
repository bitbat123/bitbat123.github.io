/*!
 * Hub UI Studio — 全站统一外观引擎
 * 零依赖、自包含。注入 CSS 变量 + 壁纸/视差背景 + 悬浮工坊面板。
 * 配置存 localStorage['hub_ui_studio_v1']，与 OJ 的外观工坊共享同一份。
 */
(function () {
  'use strict';

  var KEY = 'hub_ui_studio_v1';
  var STYLE_ID = 'hub-ui-vars';
  var WALL_ID = 'hub-ui-wallpaper';
  var CANVAS_ID = 'hub-ui-scene';
  var SCAN_ID = 'hub-ui-scanlines';
  var FAB_ID = 'hub-ui-fab';
  var PANEL_ID = 'hub-ui-panel';

  var FONTS = {
    sans: "'Segoe UI','PingFang SC','Microsoft YaHei',system-ui,sans-serif",
    serif: "Georgia,'Times New Roman','Songti SC',SimSun,serif",
    mono: "'JetBrains Mono','Cascadia Code',Consolas,monospace",
    system: "system-ui,-apple-system,'Segoe UI',sans-serif",
  };

  // 10 套预设：dark 决定文字/面板对比方向
  var PRESETS = [
    { id: 'nebula', name: '星云紫', dark: true, accent: '#8b5cf6', accent2: '#06b6d4', bg1: '#0b1020', bg2: '#1b2444', panel: '#151d36', text: '#e2e8f0', muted: '#94a3b8' },
    { id: 'eva', name: '赛博 EVA', dark: true, accent: '#a3e635', accent2: '#22d3ee', bg1: '#080f16', bg2: '#132030', panel: '#101c28', text: '#e6f4ea', muted: '#8fa8b8' },
    { id: 'midnight', name: '暗夜', dark: true, accent: '#818cf8', accent2: '#c084fc', bg1: '#0b0d18', bg2: '#1e2235', panel: '#141827', text: '#e2e8f0', muted: '#94a3b8' },
    { id: 'abyss', name: '深海', dark: true, accent: '#22d3ee', accent2: '#38bdf8', bg1: '#041824', bg2: '#0e3044', panel: '#0a2233', text: '#dbeafe', muted: '#7dd3fc' },
    { id: 'sakura', name: '樱花', dark: true, accent: '#f472b6', accent2: '#fb923c', bg1: '#1a0e16', bg2: '#3a1e2e', panel: '#2a1622', text: '#fce7f3', muted: '#f9a8d4' },
    { id: 'forest', name: '幽林', dark: true, accent: '#4ade80', accent2: '#a3e635', bg1: '#06140e', bg2: '#133422', panel: '#0c2418', text: '#dcfce7', muted: '#86efac' },
    { id: 'ember', name: '熔岩', dark: true, accent: '#fb923c', accent2: '#f87171', bg1: '#170a06', bg2: '#351a12', panel: '#26120c', text: '#ffedd5', muted: '#fdba74' },
    { id: 'cyber', name: '霓虹夜城', dark: true, accent: '#f0abfc', accent2: '#22d3ee', bg1: '#070310', bg2: '#2a0f47', panel: '#180632', text: '#fce7f3', muted: '#c4a1d6' },
    { id: 'gold', name: '黑金', dark: true, accent: '#fbbf24', accent2: '#f59e0b', bg1: '#0a0a0b', bg2: '#1c1a15', panel: '#141310', text: '#f5f0e3', muted: '#b8ab8a' },
    { id: 'mono', name: '石墨', dark: true, accent: '#cbd5e1', accent2: '#94a3b8', bg1: '#0a0a0c', bg2: '#1e1e22', panel: '#141416', text: '#e2e8f0', muted: '#94a3b8' },
    { id: 'light', name: '白隼', dark: false, accent: '#4f46e5', accent2: '#0891b2', bg1: '#eef2f8', bg2: '#ffffff', panel: '#ffffff', text: '#1e293b', muted: '#64748b' },
  ];

  var SCENES = [
    { id: 'none', name: '纯净渐变' },
    { id: 'city', name: '赛博雨夜' },
    { id: 'nebula', name: '深空星云' },
    { id: 'aurora', name: '极光山峦' },
    { id: 'forest', name: '幽林萤火' },
    { id: 'sakura', name: '樱吹雪' },
    { id: 'ember', name: '熔炉余烬' },
    { id: 'matrix', name: '黑客矩阵' },
  ];

  function presetById(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i];
    return PRESETS[0];
  }

  var DEFAULTS = {
    v: 1,
    preset: 'nebula',
    colors: null,
    scene: 'none',
    wallpaper: '',
    wallpaperBlur: 0,
    wallpaperDim: 38,
    parallax: 50,
    scanlines: false,
    vignette: true,
    particles: false,
    glass: { blur: 18, opacity: 86, radius: 16, glow: 40 },
    font: 'sans',
    scale: 100,
    density: 100,
    motion: true,
    customCss: '',
    fab: { x: null, y: null, hidden: false },
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function defaultColors(p) {
    return {
      accent: p.accent, accent2: p.accent2,
      bg1: p.bg1, bg2: p.bg2, panel: p.panel,
      text: p.text, muted: p.muted,
    };
  }

  function freshConfig(presetId) {
    var p = presetById(presetId || DEFAULTS.preset);
    var c = clone(DEFAULTS);
    c.preset = p.id;
    c.colors = defaultColors(p);
    c.dark = p.dark;
    return c;
  }

  function merge(base, patch) {
    if (!patch || typeof patch !== 'object') return base;
    var out = clone(base);
    Object.keys(patch).forEach(function (k) {
      if (patch[k] === undefined) return;
      if (patch[k] && typeof patch[k] === 'object' && !Array.isArray(patch[k])
        && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
        out[k] = merge(out[k], patch[k]);
      } else {
        out[k] = patch[k];
      }
    });
    return out;
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return freshConfig();
      var parsed = JSON.parse(raw);
      var base = freshConfig(parsed.preset);
      var merged = merge(base, parsed);
      if (!merged.colors) merged.colors = defaultColors(presetById(merged.preset));
      return merged;
    } catch (e) {
      return freshConfig();
    }
  }

  function saveConfig(cfg) {
    try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { /* 超配额忽略 */ }
  }

  var cfg = load();
  var raf = 0;
  var mouse = { x: 0, y: 0 };
  var smooth = { x: 0, y: 0 };
  var stars = [];

  // ---------------- 颜色工具 ----------------
  function hexToRgb(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length !== 6) return { r: 139, g: 92, b: 246 };
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  }
  function rgba(hex, a) {
    var c = hexToRgb(hex);
    return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a + ')';
  }
  function mix(hex, target, t) {
    var a = hexToRgb(hex), b = hexToRgb(target);
    var r = Math.round(a.r + (b.r - a.r) * t);
    var g = Math.round(a.g + (b.g - a.g) * t);
    var bl = Math.round(a.b + (b.b - a.b) * t);
    return '#' + [r, g, bl].map(function (n) { return n.toString(16).padStart(2, '0'); }).join('');
  }

  // ---------------- 注入样式 ----------------
  function buildCss(c) {
    var col = c.colors;
    var g = c.glass;
    var borderCol = c.dark ? rgba(col.text, 0.14) : 'rgba(15,23,42,0.12)';
    var panelA = Math.max(0.35, Math.min(0.98, g.opacity / 100));
    var panelBg = c.dark
      ? toRgbaString(col.panel, panelA)
      : toRgbaString(col.panel, panelA);
    var panel2 = c.dark
      ? toRgbaString(mix(col.panel, '#ffffff', 0.06), Math.min(0.99, panelA + 0.06))
      : toRgbaString(mix(col.panel, '#000000', 0.02), Math.min(0.99, panelA + 0.06));

    var css = [];
    css.push(':root{');
    css.push('--ui-accent:' + col.accent + ';');
    css.push('--ui-accent2:' + col.accent2 + ';');
    css.push('--ui-bg1:' + col.bg1 + ';');
    css.push('--ui-bg2:' + col.bg2 + ';');
    css.push('--ui-panel:' + panelBg + ';');
    css.push('--ui-panel2:' + panel2 + ';');
    css.push('--ui-text:' + col.text + ';');
    css.push('--ui-muted:' + col.muted + ';');
    css.push('--ui-border:' + borderCol + ';');
    css.push('--ui-glass-blur:' + g.blur + 'px;');
    css.push('--ui-glass-opacity:' + panelA + ';');
    css.push('--ui-radius:' + g.radius + 'px;');
    css.push('--ui-glow:' + (g.glow / 100) + ';');
    css.push('--ui-density:' + (c.density / 100) + ';');
    css.push('--ui-font:' + FONTS[c.font || 'sans'] + ';');

    // 兼容各子项目已有的变量名
    css.push('--accent:' + col.accent + ';');
    css.push('--accent2:' + col.accent2 + ';');
    css.push('--ai-accent:' + col.accent + ';');
    css.push('--wx-accent:' + col.accent + ';');
    css.push('--cg-accent:' + col.accent + ';');

    css.push('--bg:' + col.bg1 + ';');
    css.push('--bg2:' + col.bg2 + ';');
    css.push('--ai-bg:' + col.bg1 + ';');
    css.push('--wx-bg:' + col.bg1 + ';');
    css.push('--cg-bg:' + col.bg1 + ';');
    css.push('--bg-glow1:' + mix(col.bg1, col.accent, 0.22) + ';');
    css.push('--bg-glow2:' + mix(col.bg1, col.accent2, 0.2) + ';');

    css.push('--panel:' + panelBg + ';');
    css.push('--panel2:' + panel2 + ';');
    css.push('--panel-2:' + panel2 + ';');
    css.push('--panel-strong:' + toRgbaString(col.panel, Math.min(0.99, panelA + 0.1)) + ';');
    css.push('--ai-panel:' + panelBg + ';');
    css.push('--ai-panel2:' + panel2 + ';');
    css.push('--wx-side:' + toRgbaString(col.panel, Math.min(0.99, panelA + 0.04)) + ';');
    css.push('--wx-panel:' + panel2 + ';');
    css.push('--cg-panel:' + panelBg + ';');
    css.push('--card:' + panelBg + ';');
    css.push('--th-bg:' + mix(col.panel, col.bg2, 0.5) + ';');

    css.push('--border:' + borderCol + ';');
    css.push('--ai-border:' + borderCol + ';');
    css.push('--wx-border:' + borderCol + ';');
    css.push('--cg-border:' + borderCol + ';');

    css.push('--text:' + col.text + ';');
    css.push('--ai-text:' + col.text + ';');
    css.push('--wx-text:' + col.text + ';');
    css.push('--cg-text:' + col.text + ';');

    css.push('--muted:' + col.muted + ';');
    css.push('--ai-muted:' + col.muted + ';');
    css.push('--wx-muted:' + col.muted + ';');
    css.push('--cg-muted:' + col.muted + ';');

    css.push('--gold:#fbbf24;--danger:#ef4444;--ok:#22c55e;');
    css.push('}');

    // 全局基础
    css.push('html,body{background:' + col.bg1 + ' !important;}');
    css.push('body{font-family:var(--ui-font) !important;color:' + col.text + ';}');
    css.push('p,li,.gc-body p,.chat-text,.md-body,.cg-body p{line-height:calc(1.62 * var(--ui-density));}');
    css.push('#root{color:' + col.text + ';}');

    // 主题化常见容器
    css.push('.game-card,.cg-card,.auth-card,.card{background:var(--ui-panel) !important;border-color:var(--ui-border) !important;border-radius:var(--ui-radius) !important;}');
    css.push('.game-card:hover{border-color:' + col.accent + ' !important;box-shadow:0 16px 40px ' + rgba(col.accent, 0.28) + ' !important;}');
    css.push('.gc-tag{background:' + rgba(col.accent, 0.18) + ' !important;color:' + mix(col.accent, col.text, 0.45) + ' !important;}');
    css.push('.gc-go{color:' + col.accent2 + ' !important;}');
    css.push('.home-hero h1{background:linear-gradient(90deg,' + col.accent + ',' + col.accent2 + ') !important;-webkit-background-clip:text !important;background-clip:text !important;-webkit-text-fill-color:transparent !important;color:transparent !important;}');

    // 动效开关
    if (!c.motion) {
      css.push('*,*::before,*::after{transition:none !important;animation:none !important;}');
    }

    if (c.scanlines) {
      css.push('#' + SCAN_ID + '{display:block !important;}');
    }

    var scale = Math.max(85, Math.min(115, Number(c.scale) || 100));
    if (scale !== 100) {
      css.push('body{font-size:' + (scale / 100) + 'em;}');
    }

    return css.join('\n');
  }

  function toRgbaString(hex, a) {
    if (!hex) return 'rgba(20,24,40,' + a + ')';
    if (String(hex).indexOf('rgba') === 0 || String(hex).indexOf('rgb') === 0) return hex;
    return rgba(hex, a);
  }

  function ensureStyle() {
    var el = document.getElementById(STYLE_ID);
    if (!el) {
      el = document.createElement('style');
      el.id = STYLE_ID;
      document.head.appendChild(el);
    }
    return el;
  }

  // ---------------- 背景层 ----------------
  function ensureWallpaper() {
    var el = document.getElementById(WALL_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = WALL_ID;
      el.style.cssText = 'position:fixed;inset:-8%;z-index:-1;pointer-events:none;'
        + 'background-size:cover;background-position:center;background-repeat:no-repeat;'
        + 'will-change:transform;display:none;';
      document.body.appendChild(el);
    }
    return el;
  }

  function ensureScene() {
    var el = document.getElementById(CANVAS_ID);
    if (!el) {
      el = document.createElement('canvas');
      el.id = CANVAS_ID;
      el.style.cssText = 'position:fixed;inset:0;z-index:-1;pointer-events:none;width:100%;height:100%;';
      document.body.appendChild(el);
    }
    return el;
  }

  function ensureScan() {
    var el = document.getElementById(SCAN_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = SCAN_ID;
      el.style.cssText = 'position:fixed;inset:0;z-index:1;pointer-events:none;display:none;'
        + 'background:repeating-linear-gradient(0deg,rgba(0,0,0,0.16) 0 1px,transparent 1px 3px);'
        + 'opacity:.35;';
      document.body.appendChild(el);
    }
    return el;
  }

  function ensureVignette() {
    var id = 'hub-ui-vignette';
    var el = document.getElementById(id);
    if (!el) {
      el = document.createElement('div');
      el.id = id;
      el.style.cssText = 'position:fixed;inset:0;z-index:-1;pointer-events:none;';
      document.body.appendChild(el);
    }
    return el;
  }

  function applyBackground() {
    var c = cfg;
    var wp = ensureWallpaper();
    var hasWp = !!c.wallpaper;

    if (hasWp) {
      wp.style.display = 'block';
      wp.style.backgroundImage = 'url("' + String(c.wallpaper).replace(/"/g, '\\"') + '")';
      var blur = Math.max(0, Math.min(28, Number(c.wallpaperBlur) || 0));
      var dim = Math.max(0, Math.min(90, Number(c.wallpaperDim) || 0));
      wp.style.filter = blur > 0 ? 'blur(' + blur + 'px) saturate(1.05)' : 'none';
      wp.style.boxShadow = 'inset 0 0 0 9999px rgba(0,0,0,' + (dim / 100) + ')';
    } else {
      wp.style.display = 'none';
    }

    var vig = ensureVignette();
    if (c.vignette) {
      vig.style.background = 'radial-gradient(circle at 50% 40%,transparent 35%,' + rgba('#000000', 0.5) + ' 100%)';
    } else {
      vig.style.background = 'none';
    }

    var scan = ensureScan();
    scan.style.display = c.scanlines ? 'block' : 'none';

    applyScene();
  }

  // ---------------- 程序化场景 ----------------
  function resizeCanvas(canvas) {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = window.innerWidth, h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    seedStars(w, h);
    return { ctx: ctx, w: w, h: h };
  }

  function seedStars(w, h) {
    var n = Math.min(240, Math.round((w * h) / 11000));
    stars = [];
    for (var i = 0; i < n; i++) {
      stars.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 0.4 + Math.random() * 1.6,
        a: 0.25 + Math.random() * 0.7,
        tw: Math.random() * Math.PI * 2,
      });
    }
  }

  var sceneState = { canvas: null, size: { w: 0, h: 0 } };

  function applyScene() {
    var canvas = ensureScene();
    var on = cfg.scene && cfg.scene !== 'none';
    canvas.style.display = on ? 'block' : 'none';
    if (!on) return;

    sceneState.canvas = canvas;
    var s = resizeCanvas(canvas);
    sceneState.size = { w: s.w, h: s.h };

    if (!sceneState.started) {
      sceneState.started = true;
      startLoop();
      window.addEventListener('resize', function () {
        if (sceneState.canvas) {
          var r = resizeCanvas(sceneState.canvas);
          sceneState.size = { w: r.w, h: r.h };
        }
      });
      window.addEventListener('mousemove', function (e) {
        mouse.x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
        mouse.y = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      });
    }
  }

  function startLoop() {
    var last = performance.now();
    function loop(t) {
      raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      var dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      var k = Math.min(1, dt * 5);
      smooth.x += (mouse.x - smooth.x) * k;
      smooth.y += (mouse.y - smooth.y) * k;
      drawScene(t, smooth.x, smooth.y);
    }
    raf = requestAnimationFrame(loop);
  }

  function drawScene(t, mx, my) {
    var canvas = sceneState.canvas;
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext('2d');
    var w = sceneState.size.w, h = sceneState.size.h;
    if (!w || !h) return;

    var c = cfg;
    var col = c.colors;
    var depth = Math.max(0, Math.min(100, Number(c.parallax) || 0)) / 100;

    ctx.clearRect(0, 0, w, h);

    // 底层渐变
    var grad = ctx.createLinearGradient(0, 0, w * 0.5, h);
    grad.addColorStop(0, col.bg1);
    grad.addColorStop(1, col.bg2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 主光晕
    var gx = w * 0.5 + mx * 18 * depth;
    var gy = h * 0.3 + my * 14 * depth;
    var rg = ctx.createRadialGradient(gx, gy, 0, gx, gy, Math.max(w, h) * 0.8);
    rg.addColorStop(0, rgba(col.accent, 0.13));
    rg.addColorStop(0.5, rgba(col.accent, 0.04));
    rg.addColorStop(1, 'transparent');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, w, h);

    var scene = c.scene;
    if (scene === 'city') {
      drawSkyline(ctx, w, h, mx * 22 * depth, my * 12 * depth, col, 0.5);
      drawRain(ctx, w, h, mx * 34 * depth, my * 18 * depth, col, t);
      drawSkyline(ctx, w, h, mx * 52 * depth, my * 28 * depth, col, 1);
    } else if (scene === 'nebula') {
      drawStars(ctx, w, h, mx * 16 * depth, my * 10 * depth, t, 0.6);
      drawNebulaBlobs(ctx, w, h, mx * 26 * depth, my * 16 * depth, col, t);
      drawStars(ctx, w, h, mx * 46 * depth, my * 26 * depth, t, 1);
    } else if (scene === 'aurora') {
      drawStars(ctx, w, h, mx * 14 * depth, my * 9 * depth, t, 0.5);
      drawAurora(ctx, w, h, mx * 26 * depth, my * 14 * depth, col, t);
      drawRidge(ctx, w, h, mx * 44 * depth, my * 20 * depth, col);
    } else if (scene === 'forest') {
      drawTrees(ctx, w, h, mx * 20 * depth, col, 0.5);
      drawFireflies(ctx, w, h, mx * 38 * depth, my * 22 * depth, t);
      drawTrees(ctx, w, h, mx * 54 * depth, col, 1);
    } else if (scene === 'sakura') {
      drawPetals(ctx, w, h, mx * 25 * depth, my * 15 * depth, col, t, 30, 0.45);
      drawPetals(ctx, w, h, mx * 48 * depth, my * 28 * depth, col, t, 22, 0.85);
    } else if (scene === 'ember') {
      drawEmbers(ctx, w, h, mx * 22 * depth, my * 13 * depth, col, t);
      drawLavaBase(ctx, w, h, mx * 34 * depth, my * 20 * depth, t);
    } else if (scene === 'matrix') {
      drawSkyline(ctx, w, h, mx * 18 * depth, my * 10 * depth, col, 0.42);
      drawMatrixRain(ctx, w, h, mx * 36 * depth, my * 20 * depth, col, t);
    }
  }

  function drawStars(ctx, w, h, ox, oy, t, alpha) {
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      var tw = 0.6 + 0.4 * Math.sin(t / 800 + s.tw);
      ctx.globalAlpha = s.a * tw * alpha;
      ctx.fillStyle = cfg.dark ? '#dbeafe' : '#334155';
      ctx.beginPath();
      ctx.arc(s.x + ox, s.y + oy, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawNebulaBlobs(ctx, w, h, ox, oy, col, t) {
    for (var i = 0; i < 4; i++) {
      var cx = w * (0.2 + i * 0.22) + ox + Math.sin(t / 4200 + i) * 38;
      var cy = h * (0.28 + (i % 2) * 0.3) + oy + Math.cos(t / 5200 + i) * 26;
      var r = Math.max(w, h) * (0.2 + (i % 3) * 0.07);
      var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      var c1 = i % 2 === 0 ? col.accent : col.accent2;
      g.addColorStop(0, rgba(c1, 0.15));
      g.addColorStop(0.45, rgba(c1, 0.05));
      g.addColorStop(1, 'transparent');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  }

  function drawAurora(ctx, w, h, ox, oy, col, t) {
    for (var band = 0; band < 3; band++) {
      ctx.beginPath();
      var yBase = h * (0.2 + band * 0.1) + oy * 0.3;
      for (var x = 0; x <= w; x += 12) {
        var y = yBase
          + Math.sin(x * 0.003 + t / 1800 + band) * 46
          + Math.sin(x * 0.011 - t / 2600) * 18;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = rgba(band % 2 === 0 ? col.accent : col.accent2, 0.22 - band * 0.05);
      ctx.lineWidth = 46 - band * 10;
      ctx.filter = 'blur(12px)';
      ctx.stroke();
      ctx.filter = 'none';
    }
  }

  function drawRidge(ctx, w, h, ox, oy, col) {
    ctx.beginPath();
    ctx.moveTo(0, h);
    var seed = 7;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    for (var x = 0; x <= w; x += 40) {
      var y = h * 0.76 + Math.sin(x * 0.006 + ox * 0.002) * 30 * rnd() - oy * 0.15;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = rgba('#000000', cfg.dark ? 0.55 : 0.1);
    ctx.fill();
  }

  function drawSkyline(ctx, w, h, ox, oy, col, alpha) {
    var baseY = h * 0.8 + oy;
    ctx.save();
    ctx.globalAlpha = alpha;
    var seed = 1337;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    var bw = 58;
    var start = Math.floor(-ox / bw) - 1;
    var count = Math.ceil(w / bw) + 3;
    for (var i = 0; i < count; i++) {
      var idx = start + i;
      var bh = (0.1 + rnd() * 0.4) * h;
      var bx = idx * bw + (ox % bw);
      ctx.fillStyle = cfg.dark ? '#05080f' : 'rgba(30,41,59,0.85)';
      ctx.fillRect(bx, baseY - bh, bw * 0.86, bh);
      if (alpha > 0.8) {
        var cols = 2, rows = Math.floor(bh / 20);
        for (var cI = 0; cI < cols; cI++) {
          for (var rI = 0; rI < rows; rI++) {
            if (rnd() > 0.42) continue;
            ctx.fillStyle = rnd() > 0.5 ? rgba(col.accent, 0.75) : rgba(col.accent2, 0.55);
            ctx.fillRect(bx + 10 + cI * 20, baseY - bh + 12 + rI * 20, 6, 8);
          }
        }
      }
    }
    ctx.restore();
  }

  function drawRain(ctx, w, h, ox, oy, col, t) {
    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.strokeStyle = rgba(col.accent, 0.9);
    ctx.lineWidth = 1;
    for (var i = 0; i < 110; i++) {
      var seed = (i * 9301 + 49297) % 233280;
      var rx = (seed / 233280) * w;
      var speed = 420 + (i % 7) * 70;
      var ry = ((t * speed / 1000 + i * 137) % (h + 120)) - 60;
      var len = 12 + (i % 5) * 9;
      ctx.beginPath();
      ctx.moveTo(rx + ox, ry + oy);
      ctx.lineTo(rx + ox - len * 0.25, ry + oy + len);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawTrees(ctx, w, h, ox, col, alpha) {
    var baseY = h + 6;
    ctx.save();
    ctx.globalAlpha = alpha;
    var seed = 4242;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    var n = 15;
    for (var i = 0; i < n; i++) {
      var tx = (i / n) * (w + 220) - 110 + ox * (0.4 + alpha * 0.6);
      var th = (150 + rnd() * 280) * (0.5 + alpha * 0.5);
      var tw = (32 + rnd() * 44) * (0.5 + alpha * 0.5);
      ctx.fillStyle = cfg.dark ? '#03130b' : 'rgba(15,60,40,0.8)';
      ctx.fillRect(tx - tw * 0.1, baseY - th, tw * 0.2, th);
      for (var k = 0; k < 3; k++) {
        var cy = baseY - th + k * th * 0.22;
        var cw = tw * (1 - k * 0.22);
        ctx.beginPath();
        ctx.moveTo(tx, cy - th * 0.32);
        ctx.lineTo(tx - cw, cy + th * 0.14);
        ctx.lineTo(tx + cw, cy + th * 0.14);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawFireflies(ctx, w, h, ox, oy, t) {
    ctx.save();
    for (var i = 0; i < 30; i++) {
      var seed = (i * 7919) % 1000;
      var fx = ((seed / 1000) * w + Math.sin(t / 2100 + i) * 60 + ox) % (w + 40);
      var fy = ((seed * 1.7) % h + Math.cos(t / 2700 + i * 1.3) * 40 + oy);
      var pulse = 0.35 + 0.65 * Math.abs(Math.sin(t / 700 + i));
      ctx.globalAlpha = pulse;
      var g = ctx.createRadialGradient(fx, fy, 0, fx, fy, 9);
      g.addColorStop(0, 'rgba(250,204,21,0.95)');
      g.addColorStop(1, 'rgba(250,204,21,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(fx, fy, 9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawPetals(ctx, w, h, ox, oy, col, t, count, alpha) {
    ctx.save();
    for (var i = 0; i < count; i++) {
      var seed = (i * 6151) % 1000;
      var speed = 30 + (i % 5) * 13;
      var px = ((seed / 1000) * w + Math.sin(t / 1900 + i * 2) * 72 + ox) % (w + 60);
      var py = ((t / 1000) * speed + i * 97 + oy) % (h + 60) - 30;
      var rot = (t / 900 + i) % (Math.PI * 2);
      var size = 4 + (i % 4) * 2;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = i % 3 === 0 ? rgba(col.accent2, 0.75) : rgba(col.accent, 0.7);
      ctx.beginPath();
      ctx.ellipse(0, 0, size, size * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawEmbers(ctx, w, h, ox, oy, col, t) {
    ctx.save();
    for (var i = 0; i < 34; i++) {
      var seed = (i * 3571) % 1000;
      var speed = 42 + (i % 6) * 24;
      var ex = ((seed / 1000) * w + Math.sin(t / 1600 + i * 1.7) * 28 + ox) % (w + 40);
      var ey = h - (((t / 1000) * speed + i * 83) % (h + 80)) + oy;
      var size = 1.6 + (i % 4) * 1.2;
      var pulse = 0.4 + 0.6 * Math.abs(Math.sin(t / 520 + i));
      ctx.globalAlpha = pulse;
      var g = ctx.createRadialGradient(ex, ey, 0, ex, ey, size * 3);
      g.addColorStop(0, 'rgba(251,146,60,0.95)');
      g.addColorStop(0.5, 'rgba(248,113,113,0.5)');
      g.addColorStop(1, 'rgba(248,113,113,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ex, ey, size * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawLavaBase(ctx, w, h, ox, oy, t) {
    var g = ctx.createLinearGradient(0, h * 0.62, 0, h + oy);
    var pulse = 0.5 + 0.5 * Math.sin(t / 1700);
    g.addColorStop(0, 'rgba(251,146,60,0)');
    g.addColorStop(1, 'rgba(251,146,60,' + (0.2 + pulse * 0.1) + ')');
    ctx.fillStyle = g;
    ctx.fillRect(0, h * 0.62, w, h * 0.5);
  }

  function drawMatrixRain(ctx, w, h, ox, oy, col, t) {
    ctx.save();
    ctx.globalAlpha = 0.3;
    ctx.font = '13px monospace';
    ctx.fillStyle = col.accent;
    var cols = Math.ceil(w / 22) + 2;
    for (var i = 0; i < cols; i++) {
      var seed = (i * 7919) % 1000;
      var x = i * 22 + (ox % 22);
      var speed = 42 + (seed % 60);
      var offset = ((t / 1000) * speed + (seed % 500)) % (h + 300) - 150;
      for (var k = 0; k < 8; k++) {
        var y = offset + k * 18 + oy * 0.2;
        if (y < -20 || y > h + 20) continue;
        ctx.globalAlpha = 0.3 * (1 - k / 8);
        var ch = String.fromCharCode(0x30a0 + ((seed + k * 7) % 96));
        ctx.fillText(ch, x, y);
      }
    }
    ctx.restore();
  }

  // ---------------- 应用 ----------------
  function apply() {
    var style = ensureStyle();
    style.textContent = buildCss(cfg);

    var custom = document.getElementById('hub-ui-custom');
    if (!custom) {
      custom = document.createElement('style');
      custom.id = 'hub-ui-custom';
      document.head.appendChild(custom);
    }
    custom.textContent = cfg.customCss || '';

    document.documentElement.setAttribute('data-hub-motion', cfg.motion ? 'on' : 'off');
    document.documentElement.setAttribute('data-hub-dark', cfg.dark ? '1' : '0');

    applyBackground();
    saveConfig(cfg);
  }

  // ---------------- 面板 UI ----------------
  var uiBuilt = false;

  function buildUi() {
    if (uiBuilt) return;
    uiBuilt = true;

    // 悬浮按钮
    var fab = document.createElement('button');
    fab.id = FAB_ID;
    fab.type = 'button';
    fab.title = '外观工坊（Alt+T）';
    fab.innerHTML = '<span style="font-size:17px;line-height:1">🎨</span>';
    var fx = cfg.fab && cfg.fab.x, fy = cfg.fab && cfg.fab.y;
    fab.style.cssText = 'position:fixed;z-index:2147483000;width:46px;height:46px;border-radius:14px;'
      + 'display:flex;align-items:center;justify-content:center;cursor:grab;'
      + 'background:linear-gradient(135deg,rgba(20,25,40,.94),rgba(30,38,60,.94));'
      + 'border:1px solid rgba(255,255,255,.16);color:#fff;box-shadow:0 10px 30px rgba(0,0,0,.45);'
      + 'backdrop-filter:blur(14px);transition:transform .18s,box-shadow .18s;'
      + 'touch-action:none;user-select:none;padding:0;font:inherit;';
    if (fx != null && fy != null) {
      fab.style.left = fx + 'px';
      fab.style.top = fy + 'px';
    } else {
      fab.style.left = '18px';
      fab.style.bottom = '18px';
    }
    fab.addEventListener('mouseenter', function () { fab.style.transform = 'translateY(-2px) scale(1.05)'; });
    fab.addEventListener('mouseleave', function () { fab.style.transform = 'none'; });
    document.body.appendChild(fab);

    // 拖拽
    var dragging = false, moved = false, sx = 0, sy = 0, ox0 = 0, oy0 = 0;
    fab.addEventListener('pointerdown', function (e) {
      dragging = true; moved = false;
      var r = fab.getBoundingClientRect();
      sx = e.clientX; sy = e.clientY;
      ox0 = r.left; oy0 = r.top;
      fab.style.cursor = 'grabbing';
      fab.setPointerCapture(e.pointerId);
    });
    fab.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
      if (!moved) return;
      var nx = Math.max(6, Math.min(window.innerWidth - 56, ox0 + dx));
      var ny = Math.max(6, Math.min(window.innerHeight - 56, oy0 + dy));
      fab.style.left = nx + 'px';
      fab.style.top = ny + 'px';
      fab.style.bottom = 'auto';
    });
    fab.addEventListener('pointerup', function (e) {
      if (!dragging) return;
      dragging = false;
      fab.style.cursor = 'grab';
      try { fab.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (moved) {
        var r = fab.getBoundingClientRect();
        cfg.fab = { x: Math.round(r.left), y: Math.round(r.top), hidden: false };
        saveConfig(cfg);
      } else {
        togglePanel();
      }
    });

    if (cfg.fab && cfg.fab.hidden) fab.style.display = 'none';

    document.addEventListener('keydown', function (e) {
      if (e.altKey && (e.key === 't' || e.key === 'T')) {
        e.preventDefault();
        togglePanel();
      }
    });
  }

  var panelEl = null;

  function togglePanel() {
    if (panelEl) { closePanel(); return; }
    openPanel();
  }

  function closePanel() {
    if (panelEl && panelEl.parentNode) panelEl.parentNode.removeChild(panelEl);
    panelEl = null;
  }

  function openPanel() {
    if (panelEl) return;
    panelEl = document.createElement('div');
    panelEl.id = PANEL_ID;
    panelEl.style.cssText = 'position:fixed;top:0;right:0;bottom:0;width:min(400px,92vw);z-index:2147483001;'
      + 'background:rgba(10,14,24,.96);border-left:1px solid rgba(255,255,255,.12);'
      + 'box-shadow:-24px 0 80px rgba(0,0,0,.6);backdrop-filter:blur(20px);'
      + 'display:flex;flex-direction:column;color:#e2e8f0;font-family:var(--ui-font,sans-serif);'
      + 'animation:hubSlide .22s ease;';

    var style = document.createElement('style');
    style.textContent = '@keyframes hubSlide{from{transform:translateX(30px);opacity:0}to{transform:none;opacity:1}}'
      + '#hub-ui-panel .hub-sec{border-bottom:1px solid rgba(255,255,255,.07);padding:14px 18px;}'
      + '#hub-ui-panel .hub-h{font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#7c8aa5;margin-bottom:10px;}'
      + '#hub-ui-panel .hub-row{display:flex;align-items:center;gap:8px;}'
      + '#hub-ui-panel input[type=range]{width:100%;accent-color:' + cfg.colors.accent + ';}'
      + '#hub-ui-panel .hub-lbl{display:flex;justify-content:space-between;font-size:12px;margin:8px 0 4px;color:#94a3b8;}'
      + '#hub-ui-panel .hub-lbl b{color:' + cfg.colors.accent + ';font-weight:600;}'
      + '#hub-ui-panel input[type=text],#hub-ui-panel textarea,#hub-ui-panel select{'
      + 'background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);color:#e2e8f0;'
      + 'border-radius:8px;padding:7px 10px;font:inherit;font-size:12px;outline:none;width:100%;box-sizing:border-box;}'
      + '#hub-ui-panel textarea{resize:vertical;font-family:monospace;font-size:11px;}'
      + '#hub-ui-panel .hub-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;}'
      + '#hub-ui-panel .hub-chip{border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.04);'
      + 'color:#cbd5e1;border-radius:9px;padding:8px 6px;font:inherit;font-size:12px;cursor:pointer;text-align:center;}'
      + '#hub-ui-panel .hub-chip.on{border-color:' + cfg.colors.accent + ';background:rgba(139,92,246,.2);color:#fff;}'
      + '#hub-ui-panel .hub-btn{border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);'
      + 'color:#e2e8f0;border-radius:9px;padding:8px 12px;font:inherit;font-size:12px;cursor:pointer;}'
      + '#hub-ui-panel .hub-btn.primary{background:linear-gradient(135deg,' + cfg.colors.accent + ',' + cfg.colors.accent2 + ');border:0;color:#06121a;font-weight:700;}';
    panelEl.appendChild(style);

    panelEl.innerHTML += renderPanelHtml();

    document.body.appendChild(panelEl);
    wirePanel();
  }

  function renderPanelHtml() {
    var c = cfg;
    var h = [];
    h.push('<div style="display:flex;align-items:center;gap:10px;padding:16px 18px;border-bottom:1px solid rgba(255,255,255,.1);">');
    h.push('<div style="font-size:15px;font-weight:700">🎨 外观工坊</div>');
    h.push('<div style="font-size:10.5px;color:#7c8aa5">全站同步</div>');
    h.push('<div style="flex:1"></div>');
    h.push('<button class="hub-btn" data-act="close">关闭</button>');
    h.push('</div>');

    h.push('<div style="flex:1;overflow:auto">');

    // 预设
    h.push('<div class="hub-sec"><div class="hub-h">预设主题</div><div class="hub-grid">');
    PRESETS.forEach(function (p) {
      h.push('<button class="hub-chip' + (c.preset === p.id ? ' on' : '') + '" data-preset="' + p.id + '">'
        + '<span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:' + p.accent + ';margin-right:6px"></span>'
        + p.name + '</button>');
    });
    h.push('</div></div>');

    // 自定义颜色
    h.push('<div class="hub-sec"><div class="hub-h">自定义配色</div>');
    var colorKeys = [['accent', '主色'], ['accent2', '副色'], ['bg1', '背景深'], ['bg2', '背景浅'], ['panel', '面板'], ['text', '文字']];
    h.push('<div class="hub-grid">');
    colorKeys.forEach(function (kv) {
      h.push('<label style="display:flex;align-items:center;gap:7px;font-size:12px;color:#cbd5e1">'
        + '<input type="color" data-color="' + kv[0] + '" value="' + c.colors[kv[0]] + '" '
        + 'style="width:28px;height:24px;border:0;background:transparent;cursor:pointer;padding:0">'
        + kv[1] + '</label>');
    });
    h.push('</div></div>');

    // 背景场景
    h.push('<div class="hub-sec"><div class="hub-h">视差背景</div><div class="hub-grid">');
    SCENES.forEach(function (s) {
      h.push('<button class="hub-chip' + (c.scene === s.id ? ' on' : '') + '" data-scene="' + s.id + '">' + s.name + '</button>');
    });
    h.push('</div>');

    h.push('<div class="hub-lbl"><span>视差强度</span><b>' + c.parallax + '%</b></div>');
    h.push('<input type="range" min="0" max="100" value="' + c.parallax + '" data-num="parallax">');
    h.push('</div>');

    // 壁纸
    h.push('<div class="hub-sec"><div class="hub-h">自定义壁纸</div>');
    h.push('<input type="text" data-act="wp-url" placeholder="粘贴图片 URL…" value="' + (c.wallpaper && c.wallpaper.indexOf('data:') === 0 ? '' : (c.wallpaper || '')) + '">');
    h.push('<div class="hub-row" style="margin-top:8px;gap:8px">');
    h.push('<label class="hub-btn" style="cursor:pointer;flex:1;text-align:center">上传本地图片'
      + '<input type="file" accept="image/*" data-act="wp-file" style="display:none"></label>');
    h.push('<button class="hub-btn" data-act="wp-clear" style="flex:1">清除壁纸</button>');
    h.push('</div>');
    h.push('<div class="hub-lbl"><span>壁纸模糊</span><b>' + c.wallpaperBlur + 'px</b></div>');
    h.push('<input type="range" min="0" max="24" value="' + c.wallpaperBlur + '" data-num="wallpaperBlur">');
    h.push('<div class="hub-lbl"><span>暗化遮罩</span><b>' + c.wallpaperDim + '%</b></div>');
    h.push('<input type="range" min="0" max="88" value="' + c.wallpaperDim + '" data-num="wallpaperDim">');
    h.push('</div>');

    // 材质
    h.push('<div class="hub-sec"><div class="hub-h">材质与质感</div>');
    h.push('<div class="hub-lbl"><span>毛玻璃模糊</span><b>' + c.glass.blur + 'px</b></div>');
    h.push('<input type="range" min="0" max="28" value="' + c.glass.blur + '" data-glass="blur">');
    h.push('<div class="hub-lbl"><span>面板不透明度</span><b>' + c.glass.opacity + '%</b></div>');
    h.push('<input type="range" min="35" max="98" value="' + c.glass.opacity + '" data-glass="opacity">');
    h.push('<div class="hub-lbl"><span>圆角</span><b>' + c.glass.radius + 'px</b></div>');
    h.push('<input type="range" min="0" max="24" value="' + c.glass.radius + '" data-glass="radius">');
    h.push('<div class="hub-lbl"><span>霓虹辉光</span><b>' + c.glass.glow + '%</b></div>');
    h.push('<input type="range" min="0" max="100" value="' + c.glass.glow + '" data-glass="glow">');
    h.push('</div>');

    // 字体 / 缩放
    h.push('<div class="hub-sec"><div class="hub-h">排版</div>');
    h.push('<select data-act="font">');
    [['sans', '现代无衬线'], ['serif', '优雅衬线'], ['mono', '极客等宽'], ['system', '系统默认']].forEach(function (f) {
      h.push('<option value="' + f[0] + '"' + (c.font === f[0] ? ' selected' : '') + '>' + f[1] + '</option>');
    });
    h.push('</select>');
    h.push('<div class="hub-lbl"><span>界面缩放</span><b>' + c.scale + '%</b></div>');
    h.push('<input type="range" min="85" max="115" value="' + c.scale + '" data-num="scale">');
    h.push('<div class="hub-lbl"><span>行距密度</span><b>' + c.density + '%</b></div>');
    h.push('<input type="range" min="85" max="125" value="' + c.density + '" data-num="density">');
    h.push('</div>');

    // 开关
    h.push('<div class="hub-sec"><div class="hub-h">开关</div><div class="hub-grid">');
    [['motion', '悬浮动效'], ['scanlines', '扫描线'], ['vignette', '暗角']].forEach(function (k) {
      h.push('<button class="hub-chip' + (c[k[0]] ? ' on' : '') + '" data-toggle="' + k[0] + '">' + k[1] + '</button>');
    });
    h.push('</div></div>');

    // 自定义 CSS
    h.push('<div class="hub-sec"><div class="hub-h">自定义 CSS</div>');
    h.push('<textarea rows="4" data-act="css" placeholder="/* 例如 .game-card{transform:none} */">' + (c.customCss || '').replace(/</g, '&lt;') + '</textarea>');
    h.push('</div>');

    // 导入导出
    h.push('<div class="hub-sec" style="border-bottom:0">');
    h.push('<div class="hub-row" style="gap:8px">');
    h.push('<button class="hub-btn" data-act="export" style="flex:1">导出配置</button>');
    h.push('<label class="hub-btn" style="flex:1;text-align:center;cursor:pointer">导入配置'
      + '<input type="file" accept="application/json,.json" data-act="import" style="display:none"></label>');
    h.push('</div>');
    h.push('<div class="hub-row" style="gap:8px;margin-top:8px">');
    h.push('<button class="hub-btn" data-act="reset" style="flex:1">恢复默认</button>');
    h.push('</div>');
    h.push('</div>');

    h.push('</div>');
    return h.join('');
  }

  function wirePanel() {
    var p = panelEl;
    if (!p) return;

    p.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.getAttribute) return;

      var preset = t.getAttribute('data-preset');
      if (preset) {
        var pr = presetById(preset);
        cfg.preset = pr.id;
        cfg.colors = defaultColors(pr);
        cfg.dark = pr.dark;
        apply();
        rerender();
        return;
      }

      var scene = t.getAttribute('data-scene');
      if (scene) {
        cfg.scene = scene;
        apply();
        rerender();
        return;
      }

      var toggle = t.getAttribute('data-toggle');
      if (toggle) {
        cfg[toggle] = !cfg[toggle];
        apply();
        rerender();
        return;
      }

      var act = t.getAttribute('data-act');
      if (!act) return;

      if (act === 'close') { closePanel(); return; }
      if (act === 'wp-clear') {
        cfg.wallpaper = '';
        apply();
        rerender();
        return;
      }
      if (act === 'export') {
        var blob = new Blob([JSON.stringify(cfg, null, 2)], { type: 'application/json' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'ui-studio-config.json';
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
        return;
      }
      if (act === 'reset') {
        cfg = freshConfig();
        apply();
        rerender();
        return;
      }
    });

    p.addEventListener('change', function (e) {
      var t = e.target;
      if (!t) return;

      if (t.getAttribute('data-color')) {
        var key = t.getAttribute('data-color');
        cfg.colors[key] = t.value;
        cfg.preset = 'custom';
        apply();
        return;
      }

      if (t.getAttribute('data-act') === 'font') {
        cfg.font = t.value;
        apply();
        return;
      }

      if (t.getAttribute('data-act') === 'wp-file') {
        var file = t.files && t.files[0];
        if (!file) return;
        compressImage(file, function (dataUrl) {
          cfg.wallpaper = dataUrl;
          apply();
          rerender();
        });
        return;
      }

      if (t.getAttribute('data-act') === 'import') {
        var f2 = t.files && t.files[0];
        if (!f2) return;
        var reader = new FileReader();
        reader.onload = function () {
          try {
            var parsed = JSON.parse(String(reader.result));
            cfg = merge(freshConfig(parsed.preset), parsed);
            if (!cfg.colors) cfg.colors = defaultColors(presetById(cfg.preset));
            apply();
            rerender();
          } catch (err) {
            alert('配置格式不正确');
          }
        };
        reader.readAsText(f2);
        return;
      }

      if (t.getAttribute('data-act') === 'css') {
        cfg.customCss = t.value;
        apply();
        return;
      }
    });

    p.addEventListener('input', function (e) {
      var t = e.target;
      if (!t) return;

      var num = t.getAttribute('data-num');
      if (num) {
        cfg[num] = Number(t.value);
        apply();
        updateLabels();
        return;
      }

      var glass = t.getAttribute('data-glass');
      if (glass) {
        cfg.glass[glass] = Number(t.value);
        apply();
        updateLabels();
        return;
      }

      var act = t.getAttribute('data-act');
      if (act === 'css') {
        cfg.customCss = t.value;
        apply();
        return;
      }
      if (act === 'wp-url') {
        // 输入时实时应用（支持粘贴）
        cfg.wallpaper = t.value.trim();
        apply();
        return;
      }
    });
  }

  function updateLabels() {
    if (!panelEl) return;
    var inputs = panelEl.querySelectorAll('input[type=range]');
    for (var i = 0; i < inputs.length; i++) {
      var el = inputs[i];
      var num = el.getAttribute('data-num');
      var glass = el.getAttribute('data-glass');
      var label = el.previousElementSibling;
      if (!label) continue;
      var b = label.querySelector('b');
      if (!b) continue;
      if (num) {
        b.textContent = num === 'wallpaperBlur' ? el.value + 'px'
          : (num === 'scale' || num === 'density' || num === 'parallax' || num === 'wallpaperDim') ? el.value + '%'
            : el.value;
      } else if (glass) {
        b.textContent = glass === 'blur' ? el.value + 'px'
          : glass === 'radius' ? el.value + 'px'
            : el.value + '%';
      }
    }
  }

  function rerender() {
    if (!panelEl) return;
    var scroll = panelEl.querySelector('div[style*="overflow"]');
    var top = scroll ? scroll.scrollTop : 0;
    var wasOpen = true;
    closePanel();
    if (wasOpen) {
      openPanel();
      var scroll2 = panelEl.querySelector('div[style*="overflow"]');
      if (scroll2) scroll2.scrollTop = top;
    }
  }

  // 壁纸压缩，避免爆 localStorage
  function compressImage(file, cb) {
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        var maxW = 1680;
        var scale = Math.min(1, maxW / img.width);
        var w = Math.round(img.width * scale);
        var h = Math.round(img.height * scale);
        var cv = document.createElement('canvas');
        cv.width = w;
        cv.height = h;
        var ctx = cv.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        var out = cv.toDataURL('image/jpeg', 0.82);
        // 超过 3MB 再压一次
        if (out.length > 3 * 1024 * 1024) out = cv.toDataURL('image/jpeg', 0.6);
        cb(out);
      };
      img.onerror = function () { alert('图片读取失败'); };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  // ---------------- 对外 API ----------------
  window.HubUI = {
    open: function () { buildUi(); openPanel(); },
    close: closePanel,
    toggle: function () { buildUi(); togglePanel(); },
    apply: apply,
    getConfig: function () { return clone(cfg); },
    setConfig: function (patch) {
      cfg = merge(cfg, patch);
      apply();
      if (panelEl) rerender();
    },
    reset: function () { cfg = freshConfig(); apply(); if (panelEl) rerender(); },
    presets: PRESETS,
    scenes: SCENES,
  };

  // ---------------- 启动 ----------------
  function boot() {
    apply();
    buildUi();

    // 跨标签页同步
    window.addEventListener('storage', function (e) {
      if (e.key !== KEY || !e.newValue) return;
      try {
        var parsed = JSON.parse(e.newValue);
        cfg = merge(freshConfig(parsed.preset), parsed);
        if (!cfg.colors) cfg.colors = defaultColors(presetById(cfg.preset));
        apply();
        if (panelEl) rerender();
      } catch (err) { /* ignore */ }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
