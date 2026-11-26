// 自定义游戏：管理员上传一段 HTML，普通用户在这里玩。
// 安全考虑：
// - HTML 存在 social.custom_games，播放时用 <iframe sandbox="allow-scripts"> 隔离，
//   不给 allow-same-origin，所以脚本拿不到本页的 localStorage / token。
// - 只允许管理员/超级管理员创建、修改、删除。
const { run, parseRows } = require('./social.js');

const MAX_HTML = 500 * 1024;      // 单个游戏 HTML 最大 500KB
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;

function litText(v) {
  return `'${String(v ?? '').replace(/\u0000/g, '').replace(/'/g, "''")}'`;
}
function lit(v) {
  const s = String(v);
  if (!/^[\w\u4e00-\u9fa5.\-:+ T]*$/.test(s)) throw new Error('非法字符');
  return `'${s.replace(/'/g, "''")}'`;
}

function checkSlug(slug) {
  if (!SLUG_RE.test(slug)) throw new Error('短名只能用 2–41 位小写字母、数字和连字符');
  return slug;
}

const SELECT = `id, slug, title, author, description, icon, published, plays,
                extract(epoch from created_at) * 1000 AS created_ms,
                extract(epoch from updated_at) * 1000 AS updated_ms`;

function toGame(r, withHtml = false) {
  if (!r) return null;
  const g = {
    id: Number(r.id),
    slug: r.slug,
    title: r.title,
    author: r.author,
    description: r.description || '',
    icon: r.icon || '🎮',
    published: r.published === true || r.published === 't' || r.published === 'true',
    plays: Number(r.plays || 0),
    createdAt: Number(r.created_ms),
    updatedAt: Number(r.updated_ms),
  };
  if (withHtml) g.html = r.html || '';
  return g;
}

const games = {
  /** 列表：published=true 时只返回已发布的 */
  async list({ onlyPublished = true } = {}) {
    const where = onlyPublished ? 'WHERE published = true' : '';
    const res = await run(`SELECT ${SELECT} FROM social.custom_games ${where} ORDER BY updated_at DESC LIMIT 200`);
    return parseRows(res).map((r) => toGame(r));
  },

  /** 取单个（含 HTML 正文） */
  async get(slug) {
    checkSlug(slug);
    const res = await run(`SELECT ${SELECT}, html FROM social.custom_games WHERE slug = ${lit(slug)} LIMIT 1`);
    return toGame(parseRows(res)[0], true);
  },

  /** 新建或覆盖（按 slug 唯一）。author 是操作者。 */
  async save({ slug, title, description, html, icon, published, author }) {
    checkSlug(slug);
    const t = String(title || '').slice(0, 60).trim();
    if (!t) throw new Error('游戏名不能为空');
    const h = String(html || '');
    if (!h.trim()) throw new Error('HTML 内容不能为空');
    if (h.length > MAX_HTML) throw new Error(`HTML 太大（上限 ${Math.round(MAX_HTML / 1024)}KB）`);
    const d = String(description || '').slice(0, 200);
    const ic = String(icon || '🎮').slice(0, 8);
    const pub = published !== false;

    const exist = await run(`SELECT id, author FROM social.custom_games WHERE slug = ${lit(slug)} LIMIT 1`);
    const row = parseRows(exist)[0];

    if (row) {
      await run(
        `UPDATE social.custom_games
            SET title = ${litText(t)}, description = ${litText(d)}, html = ${litText(h)},
                icon = ${litText(ic)}, published = ${pub ? 'true' : 'false'}, updated_at = now()
          WHERE slug = ${lit(slug)}`,
      );
    } else {
      await run(
        `INSERT INTO social.custom_games (slug, title, author, description, html, icon, published)
         VALUES (${lit(slug)}, ${litText(t)}, ${lit(author)}, ${litText(d)}, ${litText(h)}, ${litText(ic)}, ${pub ? 'true' : 'false'})`,
      );
    }
    return games.get(slug);
  },

  async remove(slug) {
    checkSlug(slug);
    const res = await run(`DELETE FROM social.custom_games WHERE slug = ${lit(slug)}`);
    return (res.AffectedRows || 0) > 0;
  },

  /** 播放计数 +1（不返回错误，失败静默） */
  async bumpPlay(slug) {
    try {
      checkSlug(slug);
      await run(`UPDATE social.custom_games SET plays = plays + 1 WHERE slug = ${lit(slug)}`);
    } catch { /* 忽略 */ }
  },
};

module.exports = { games, MAX_HTML, SLUG_RE };
