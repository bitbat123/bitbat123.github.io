// 自定义游戏：任何「青铜及以上」用户都能做游戏，但发布要经过审核。
//
// 审核流程：
//   保存（published=true）→ review='pending'，游戏库看不到
//   管理员点「通过」 → review='approved'，游戏库可见
//   管理员点「拒绝」 → review='rejected'，作者能看到但玩家看不到
//
// 权限：
//   - 编辑/删除自己的游戏：青铜及以上
//   - 编辑/删除别人的游戏：只有超管
//   - 审核：管理员及以上
//   - 发布配额：黄金/白银 1 次每周，青铜 1 次每月，管理员/超管无限
//
// 安全：
//   播放时用 <iframe sandbox="allow-scripts allow-forms allow-modals allow-popups">
//   隔离，不给 allow-same-origin，所以脚本拿不到本页的 localStorage / token。
const { run, parseRows } = require('./social.js');

const MAX_HTML = 500 * 1024;      // 单个游戏 HTML 最大 500KB
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;
const REVIEW = new Set(['pending', 'approved', 'rejected']);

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

const SELECT = `id, slug, title, author, description, icon, published,
                COALESCE(review, 'approved') AS review, plays,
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
    review: r.review || 'approved',
    plays: Number(r.plays || 0),
    createdAt: Number(r.created_ms),
    updatedAt: Number(r.updated_ms),
  };
  if (withHtml) g.html = r.html || '';
  return g;
}

const games = {
  /**
   * 游戏库列表（只返回已发布且已通过的）。
   * @param {boolean} onlyVisible true = 只给普通用户看的（published && approved）
   */
  async list({ onlyVisible = true } = {}) {
    const where = onlyVisible ? "WHERE published = true AND COALESCE(review,'approved') = 'approved'" : '';
    const res = await run(`SELECT ${SELECT} FROM social.custom_games ${where} ORDER BY updated_at DESC LIMIT 200`);
    return parseRows(res).map((r) => toGame(r));
  },

  /** 某个作者的全部游戏（含草稿和待审） */
  async listMine(author) {
    const res = await run(
      `SELECT ${SELECT} FROM social.custom_games WHERE author = ${lit(author)} ORDER BY updated_at DESC LIMIT 200`,
    );
    return parseRows(res).map((r) => toGame(r));
  },

  /** 待审核列表（管理员用） */
  async listPendingReview() {
    const res = await run(
      `SELECT ${SELECT} FROM social.custom_games
        WHERE COALESCE(review,'approved') = 'pending'
        ORDER BY updated_at ASC LIMIT 200`,
    );
    return parseRows(res).map((r) => toGame(r));
  },

  /** 取单个（含 HTML 正文） */
  async get(slug) {
    checkSlug(slug);
    const res = await run(`SELECT ${SELECT}, html FROM social.custom_games WHERE slug = ${lit(slug)} LIMIT 1`);
    return toGame(parseRows(res)[0], true);
  },

  /**
   * 新建或覆盖（按 slug 唯一）。
   * @param {object} o
   * @param {string} o.operator 操作者用户名
   * @param {boolean} o.canPublishDirectly 管理员以上可跳过审核
   */
  async save({ slug, title, description, html, icon, published, operator, canPublishDirectly }) {
    checkSlug(slug);
    const t = String(title || '').slice(0, 60).trim();
    if (!t) throw new Error('游戏名不能为空');
    const h = String(html || '');
    if (!h.trim()) throw new Error('HTML 内容不能为空');
    if (h.length > MAX_HTML) throw new Error(`HTML 太大（上限 ${Math.round(MAX_HTML / 1024)}KB）`);
    const d = String(description || '').slice(0, 200);
    const ic = String(icon || '🎮').slice(0, 8);
    const pub = published !== false;

    const exist = await run(`SELECT id, author, COALESCE(review,'approved') AS review FROM social.custom_games WHERE slug = ${lit(slug)} LIMIT 1`);
    const row = parseRows(exist)[0];

    if (row) {
      // 只有作者本人或超管能改
      if (row.author !== operator && !canPublishDirectly) {
        throw new Error('只能编辑自己的游戏');
      }
      // 已通过的游戏再编辑：管理员直接保留 approved；普通人重新进审核
      let review = row.review || 'approved';
      if (!canPublishDirectly) {
        // 内容改了就重新审核；只是改草稿状态则不动
        review = pub ? 'pending' : review;
      }
      await run(
        `UPDATE social.custom_games
            SET title = ${litText(t)}, description = ${litText(d)}, html = ${litText(h)},
                icon = ${litText(ic)}, published = ${pub ? 'true' : 'false'},
                review = ${lit(review)}, updated_at = now()
          WHERE slug = ${lit(slug)}`,
      );
    } else {
      // 新建：管理员直接 approved，其他人 pending
      const review = canPublishDirectly ? 'approved' : 'pending';
      await run(
        `INSERT INTO social.custom_games (slug, title, author, description, html, icon, published, review)
         VALUES (${lit(slug)}, ${litText(t)}, ${lit(operator)}, ${litText(d)}, ${litText(h)},
                 ${litText(ic)}, ${pub ? 'true' : 'false'}, ${lit(review)})`,
      );
    }
    return games.get(slug);
  },

  /**
   * 删除。
   * @param {boolean} isSuper 只有超管能删别人的
   */
  async remove(slug, operator, isSuper) {
    checkSlug(slug);
    const res = await run(`SELECT author FROM social.custom_games WHERE slug = ${lit(slug)} LIMIT 1`);
    const row = parseRows(res)[0];
    if (!row) return false;
    if (row.author !== operator && !isSuper) throw new Error('只能删除自己的游戏');
    const del = await run(`DELETE FROM social.custom_games WHERE slug = ${lit(slug)}`);
    return (del.AffectedRows || 0) > 0;
  },

  /** 审核：管理员及以上 */
  async review(slug, decision, reviewer) {
    checkSlug(slug);
    if (!REVIEW.has(decision)) throw new Error('审核决定只能是通过或拒绝');
    if (decision === 'pending') throw new Error('不能设回待审');
    await run(
      `UPDATE social.custom_games SET review = ${lit(decision)}, updated_at = now()
        WHERE slug = ${lit(slug)}`,
    );
    return games.get(slug);
  },

  /** 播放计数 +1（不返回错误，失败静默） */
  async bumpPlay(slug) {
    try {
      checkSlug(slug);
      await run(`UPDATE social.custom_games SET plays = plays + 1 WHERE slug = ${lit(slug)}`);
    } catch { /* 忽略 */ }
  },
};

module.exports = { games, MAX_HTML, SLUG_RE, REVIEW };
