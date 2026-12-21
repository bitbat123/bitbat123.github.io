// PathForge 联机：房间 + 状态同步
// 模型：放塔方为权威端（跑引擎），放怪方通过房间下发放怪指令。
const { run, parseRows } = require('./social.js');

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function lit(s) {
  if (s == null) return 'NULL';
  return `'${String(s).replace(/'/g, "''")}'`;
}
function litJson(o) {
  return `${lit(JSON.stringify(o == null ? null : o))}::jsonb`;
}
function parseMaybeJson(v) {
  if (v == null) return null;
  if (typeof v === 'object') return v;
  try { return JSON.parse(v); } catch { return null; }
}

function makeCode() {
  let s = '';
  for (let i = 0; i < 5; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}

let schemaReady = false;
async function ensureSchema() {
  if (schemaReady) return;
  await run(`CREATE TABLE IF NOT EXISTS social.pf_rooms (
    code text PRIMARY KEY,
    level_id text NOT NULL DEFAULT '',
    host text NOT NULL DEFAULT '',
    guest text NOT NULL DEFAULT '',
    state jsonb NOT NULL DEFAULT '{}'::jsonb,
    spawns jsonb NOT NULL DEFAULT '[]'::jsonb,
    paused boolean NOT NULL DEFAULT false,
    paused_by text NOT NULL DEFAULT '',
    status text NOT NULL DEFAULT 'waiting',
    winner text NOT NULL DEFAULT '',
    started_at bigint NOT NULL DEFAULT 0,
    level_picked_by text NOT NULL DEFAULT '',
    updated_at timestamptz NOT NULL DEFAULT now()
  )`);
  // 老表补列（CREATE TABLE IF NOT EXISTS 不会加列）
  await run("ALTER TABLE social.pf_rooms ADD COLUMN IF NOT EXISTS level_picked_by text NOT NULL DEFAULT ''");
  schemaReady = true;
}

const ROOM_TTL_MS = 30 * 60 * 1000;

/** 清理超过 30 分钟没动的房间 */
async function gc() {
  const cutoff = Date.now() - ROOM_TTL_MS;
  await run(`DELETE FROM social.pf_rooms WHERE started_at < ${cutoff} AND started_at > 0`);
}

async function getRoom(code) {
  const res = await run(
    `SELECT * FROM social.pf_rooms WHERE code = ${lit(String(code || '').toUpperCase())} LIMIT 1`,
  );
  return parseRows(res)[0] || null;
}

function toRoom(r) {
  if (!r) return null;
  return {
    code: r.code,
    levelId: r.level_id || '',
    levelPickedBy: r.level_picked_by || '',
    host: r.host,
    guest: r.guest,
    state: parseMaybeJson(r.state) || {},
    spawns: parseMaybeJson(r.spawns) || [],
    paused: !!r.paused,
    pausedBy: r.paused_by || '',
    status: r.status,
    winner: r.winner || '',
    startedAt: Number(r.started_at) || 0,
  };
}

const pf = {
  /** 房主建房 */
  async create({ username, levelId }) {
    await ensureSchema();
    if (!username) throw new Error('请先登录');

    // 玩家已在别的房间里且是房主 → 先解散
    await run(`DELETE FROM social.pf_rooms WHERE host = ${lit(username)}`);

    let code = makeCode();
    for (let i = 0; i < 6; i++) {
      const exists = await getRoom(code);
      if (!exists) break;
      code = makeCode();
    }
    await run(`INSERT INTO social.pf_rooms
      (code, level_id, host, guest, state, spawns, paused, paused_by, status, winner, started_at)
      VALUES (${lit(code)}, '', ${lit(username)}, '',
        '{}'::jsonb, '[]'::jsonb, false, '', 'waiting', '', ${Date.now()})`);
    return { ok: true, code, role: 'host' };
  },

  /** 加入房间（放怪方） */
  async join({ username, code }) {
    await ensureSchema();
    if (!username) throw new Error('请先登录');
    const room = await getRoom(code);
    if (!room) throw new Error('房间不存在');
    if (room.host === username) throw new Error('不能加入自己的房间');
    if (room.guest && room.guest !== username) throw new Error('房间已满');
    // 双方到齐 → ready（等待选关）；关卡选好后才是 playing
    if (room.status === 'playing') throw new Error('对局已开始');

    await run(`UPDATE social.pf_rooms SET
      guest = ${lit(username)},
      status = 'ready',
      started_at = ${Date.now()},
      updated_at = now()
      WHERE code = ${lit(room.code)}`);
    return { ok: true, code: room.code, role: 'guest', levelId: room.level_id };
  },

  /**
   * 同步。
   * - 房主：上传 state，取走 spawns（并清空）
   * - 客人：上传 spawns（追加）、暂停开关，取走 state
   */
  async sync({ username, code, state, spawns, paused, winner, status, levelId }) {
    await ensureSchema();
    const room = await getRoom(code);
    if (!room) throw new Error('房间不存在');
    const isHost = room.host === username;
    const isGuest = room.guest === username;
    if (!isHost && !isGuest) throw new Error('你不在这个房间里');

    const sets = [];

    // ---- 选关卡：谁先选谁生效（先到先得，不可覆盖）----
    const wantLevel = String(levelId || '').trim();
    if (wantLevel && !room.level_id && room.guest) {
      sets.push(`level_id = ${lit(wantLevel)}`);
      sets.push(`level_picked_by = ${lit(username)}`);
      sets.push(`status = 'playing'`);
    }

    if (isHost) {
      if (state) sets.push(`state = ${litJson(state)}`);
      if (winner) sets.push(`winner = ${lit(winner)}`);
      // 只有「对局结束」允许房主改状态；playing 由选关决定，不能被同步覆盖
      if (status === 'over') sets.push(`status = 'over'`);
      // 房主恢复/暂停也生效
      if (typeof paused === 'boolean') {
        sets.push(`paused = ${paused ? 'true' : 'false'}`);
        sets.push(`paused_by = ${paused ? lit(username) : "''"}`);
      }
    } else {
      // 客人：追加放怪指令
      if (Array.isArray(spawns) && spawns.length) {
        const cur = parseMaybeJson(room.spawns) || [];
        const merged = cur.concat(spawns).slice(-80);
        sets.push(`spawns = ${litJson(merged)}`);
      }
      if (typeof paused === 'boolean') {
        sets.push(`paused = ${paused ? 'true' : 'false'}`);
        sets.push(`paused_by = ${paused ? lit(username) : "''"}`);
      }
    }

    if (sets.length) {
      sets.push('updated_at = now()');
      await run(`UPDATE social.pf_rooms SET ${sets.join(', ')} WHERE code = ${lit(room.code)}`);
    }

    const fresh = await getRoom(code);
    const out = toRoom(fresh);

    // 房主取走待处理的放怪指令
    if (isHost && out.spawns.length) {
      await run(`UPDATE social.pf_rooms SET spawns = '[]'::jsonb WHERE code = ${lit(room.code)}`);
      out.spawns = out.spawns;
    } else if (!isHost) {
      out.spawns = [];
    }

    return {
      ok: true,
      role: isHost ? 'host' : 'guest',
      room: out,
      pendingSpawns: isHost ? (parseMaybeJson(fresh && fresh.spawns) || []) : [],
    };
  },

  /** 只读查询（大厅轮询） */
  async get({ username, code }) {
    await ensureSchema();
    const room = await getRoom(code);
    if (!room) throw new Error('房间不存在');
    return { ok: true, room: toRoom(room), me: username };
  },

  /** 离开 / 解散 */
  async leave({ username, code }) {
    await ensureSchema();
    const room = await getRoom(code);
    if (!room) return { ok: true };
    if (room.host === username) {
      await run(`DELETE FROM social.pf_rooms WHERE code = ${lit(room.code)}`);
      return { ok: true, dismissed: true };
    }
    if (room.guest === username) {
      await run(`UPDATE social.pf_rooms SET guest = '', status = 'waiting', winner = 'host', updated_at = now()
        WHERE code = ${lit(room.code)}`);
    }
    return { ok: true };
  },

  /** 房间快照（大厅调试用） */
  async debug() {
    await ensureSchema();
    await gc();
    const rows = parseRows(await run(`SELECT code, host, guest, status FROM social.pf_rooms ORDER BY updated_at DESC LIMIT 20`));
    return { ok: true, rooms: rows };
  },
};

module.exports = { pf };
