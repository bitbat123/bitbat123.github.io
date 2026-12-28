// AI 对话的「多会话」存储：每个用户最多保存 MAX_CONVS 条对话
// 数据表：
//   social.ai_convs   (id, username, title, created_at, updated_at)
//   social.ai_history (原有表 + conv_id 列)
//
// 注意：ExecutePGSql 对 INSERT ... RETURNING 不返回 Rows，
// 要用 WITH ins AS (INSERT ... RETURNING ...) SELECT ... FROM ins 包一层。
const { run, parseRows } = require('./social.js');

const MAX_CONVS = 3;

function litText(v) {
  return `'${String(v ?? '').replace(/\u0000/g, '').replace(/'/g, "''")}'`;
}

/** 第一句话当对话标题 */
function titleOf(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t) return '新对话';
  return t.length > 24 ? t.slice(0, 24) + '…' : t;
}

let schemaReady = false;
async function ensureSchema() {
  if (schemaReady) return;
  try {
    await run(`CREATE TABLE IF NOT EXISTS social.ai_convs (
      id serial PRIMARY KEY,
      username text NOT NULL,
      title text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`);
    await run(`CREATE INDEX IF NOT EXISTS ai_convs_user_idx ON social.ai_convs (username)`);
    await run(`ALTER TABLE social.ai_history ADD COLUMN IF NOT EXISTS conv_id integer NOT NULL DEFAULT 0`);
    await run(`CREATE INDEX IF NOT EXISTS ai_history_conv_idx ON social.ai_history (conv_id)`);
    schemaReady = true;
  } catch (e) {
    // 建表失败下次再试（比如权限暂不可用）
    console.error('aiconv ensureSchema:', e.message);
  }
}

/** 老数据（conv_id=0）自动归到一条「以前的对话」里 */
async function migrateLegacy(me) {
  const cntRes = await run(
    `SELECT count(*)::int AS c FROM social.ai_history WHERE username = ${litText(me)} AND conv_id = 0`,
  );
  const c = Number(parseRows(cntRes)[0]?.c || 0);
  if (!c) return;
  const firstRes = await run(
    `SELECT content FROM social.ai_history
      WHERE username = ${litText(me)} AND conv_id = 0 AND role = 'user'
      ORDER BY id ASC LIMIT 1`,
  );
  const title = titleOf(parseRows(firstRes)[0]?.content || '以前的对话');
  const ins = await run(
    `WITH ins AS (
       INSERT INTO social.ai_convs (username, title)
       VALUES (${litText(me)}, ${litText(title)})
       RETURNING id
     ) SELECT id FROM ins`,
  );
  const id = Number(parseRows(ins)[0]?.id || 0);
  if (id) {
    await run(`UPDATE social.ai_history SET conv_id = ${id} WHERE username = ${litText(me)} AND conv_id = 0`);
  }
}

function toConv(r) {
  return {
    id: Number(r.id),
    title: r.title || '新对话',
    count: Number(r.cnt || 0),
    at: Number(r.created_ms || 0),
    updatedAt: Number(r.updated_ms || 0),
  };
}

/** 列表（按最近更新排序，最多 MAX_CONVS 条） */
async function list(me) {
  await ensureSchema();
  await migrateLegacy(me);
  const res = await run(
    `SELECT c.id, c.title,
            extract(epoch from c.created_at) * 1000 AS created_ms,
            extract(epoch from c.updated_at) * 1000 AS updated_ms,
            (SELECT count(*)::int FROM social.ai_history h WHERE h.conv_id = c.id) AS cnt
       FROM social.ai_convs c
      WHERE c.username = ${litText(me)}
      ORDER BY c.updated_at DESC, c.id DESC
      LIMIT ${MAX_CONVS}`,
  );
  return parseRows(res).map(toConv);
}

/** 删除一条对话及其消息 */
async function remove(me, id) {
  await ensureSchema();
  const n = Number(id) || 0;
  if (!n) throw new Error('对话不存在');
  await run(`DELETE FROM social.ai_history WHERE username = ${litText(me)} AND conv_id = ${n}`);
  await run(`DELETE FROM social.ai_convs WHERE username = ${litText(me)} AND id = ${n}`);
}

/** 新建对话；已满 3 条时自动删除最早的一条 */
async function create(me) {
  await ensureSchema();
  await migrateLegacy(me);
  const existing = await list(me);
  let dropped = null;
  if (existing.length >= MAX_CONVS) {
    const oldest = existing[existing.length - 1];
    await remove(me, oldest.id);
    dropped = { id: oldest.id, title: oldest.title };
  }
  const ins = await run(
    `WITH ins AS (
       INSERT INTO social.ai_convs (username, title)
       VALUES (${litText(me)}, '新对话')
       RETURNING id, title
     ) SELECT id, title FROM ins`,
  );
  const row = parseRows(ins)[0] || {};
  const conv = {
    id: Number(row.id),
    title: row.title || '新对话',
    count: 0,
    at: Date.now(),
    updatedAt: Date.now(),
  };
  const convs = await list(me);
  return { conv, dropped, convs };
}

module.exports = { MAX_CONVS, list, create, remove, ensureSchema, titleOf };
