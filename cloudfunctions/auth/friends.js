// 好友与群聊
//
// 好友规则：
//   A 申请加 B → social.friends 里一条 (requester=A, target=B, status='pending')
//   B 同意     → status='accepted'，双向成为好友
//   只有好友之间能发私聊；不在好友列表里的人在侧边栏看不到
//
// 群聊规则：
//   任何登录用户可建群，创建者自动成为群主并加入
//   群主可拉人、踢人、解散
//   普通成员可退群
const { run, parseRows } = require('./social.js');

const USERNAME_RE = /^[A-Za-z0-9_\u4e00-\u9fa5]{2,20}$/;
const MAX_GROUP_NAME = 30;
const MAX_GROUP_MEMBERS = 100;

function litText(v) {
  return `'${String(v ?? '').replace(/\u0000/g, '').replace(/'/g, "''")}'`;
}
function lit(v) {
  const s = String(v);
  if (!/^[\w\u4e00-\u9fa5.\-:+ T]*$/.test(s)) throw new Error('非法字符');
  return `'${s.replace(/'/g, "''")}'`;
}
function checkUsername(u) {
  if (!USERNAME_RE.test(u)) throw new Error('非法用户名');
  return u;
}


/** 直接查 users.tier（不依赖 tiers.js，避免循环 require） */
async function tiersOfUser(username) {
  if (!USERNAME_RE.test(username)) return null;
  const res = await run(`SELECT tier FROM auth_private.users WHERE username = ${lit(username)} LIMIT 1`);
  const r = parseRows(res)[0];
  return r ? (r.tier || 'bronze') : null;
}
// ---------------- 好友 ----------------
const friends = {
  /**
   * 申请加好友。三种情况：
   *   - 没有记录 → 新建 pending
   *   - 对方已经申请过我 → 直接互相成为好友（自动通过）
   *   - 已经是好友 → 报错
   */
  async request(from, to) {
    checkUsername(from);
    checkUsername(to);
    if (from === to) throw new Error('不能加自己为好友');

    // 检查是否已经是好友
    const existing = await run(
      `SELECT requester, target, status FROM social.friends
        WHERE (requester = ${lit(from)} AND target = ${lit(to)})
           OR (requester = ${lit(to)} AND target = ${lit(from)})
        LIMIT 1`,
    );
    const row = parseRows(existing)[0];

    if (row) {
      if (row.status === 'accepted') throw new Error('你们已经是好友了');
      if (row.status === 'blocked') throw new Error('无法添加');
      // 对方已经申请过我 → 直接通过
      if (row.requester === to && row.status === 'pending') {
        await run(
          `UPDATE social.friends SET status = 'accepted', updated_at = now()
            WHERE requester = ${lit(to)} AND target = ${lit(from)}`,
        );
        return { status: 'accepted', autoAccepted: true };
      }
      // 我申请过、还没回应 → 保持 pending
      return { status: 'pending', alreadyRequested: true };
    }

    await run(
      `INSERT INTO social.friends (requester, target, status)
       VALUES (${lit(from)}, ${lit(to)}, 'pending')`,
    );
    return { status: 'pending' };
  },

  /** 同意某个申请 */
  async accept(me, requester) {
    checkUsername(requester);
    const res = await run(
      `UPDATE social.friends SET status = 'accepted', updated_at = now()
        WHERE requester = ${lit(requester)} AND target = ${lit(me)} AND status = 'pending'`,
    );
    if (!(res.AffectedRows > 0)) throw new Error('没有这个待处理的申请');
    return true;
  },

  /** 拒绝申请：直接删掉记录 */
  async reject(me, requester) {
    checkUsername(requester);
    await run(
      `DELETE FROM social.friends
        WHERE requester = ${lit(requester)} AND target = ${lit(me)} AND status = 'pending'`,
    );
    return true;
  },

  /** 删除好友（双向） */
  async remove(me, other) {
    checkUsername(other);
    await run(
      `DELETE FROM social.friends
        WHERE status = 'accepted'
          AND ((requester = ${lit(me)} AND target = ${lit(other)})
            OR (requester = ${lit(other)} AND target = ${lit(me)}))`,
    );
    return true;
  },

  /** 我的好友列表（只含 accepted） */
  async list(me) {
    const res = await run(
      `SELECT
         CASE WHEN requester = ${lit(me)} THEN target ELSE requester END AS friend,
         requester, target
       FROM social.friends
       WHERE status = 'accepted'
         AND (requester = ${lit(me)} OR target = ${lit(me)})
       ORDER BY updated_at DESC`,
    );
    return parseRows(res).map((r) => r.friend);
  },

  /** 收到的好友申请（别人申请我，pending） */
  async incoming(me) {
    const res = await run(
      `SELECT requester, extract(epoch from created_at) * 1000 AS ms
         FROM social.friends
        WHERE target = ${lit(me)} AND status = 'pending'
        ORDER BY created_at DESC`,
    );
    return parseRows(res).map((r) => ({ username: r.requester, at: Number(r.ms) }));
  },

  /** 我发出的申请（我申请别人，pending） */
  async outgoing(me) {
    const res = await run(
      `SELECT target, extract(epoch from created_at) * 1000 AS ms
         FROM social.friends
        WHERE requester = ${lit(me)} AND status = 'pending'
        ORDER BY created_at DESC`,
    );
    return parseRows(res).map((r) => ({ username: r.target, at: Number(r.ms) }));
  },

  /**
   * 是否是「有效好友」。
   * 规则：管理员/超管自动是所有人的好友，管理员之间也互为好友。
   * 这样管理员不用一个个加好友就能私聊任何人、建群拉人。
   */
  async areFriends(a, b) {
    if (!USERNAME_RE.test(a) || !USERNAME_RE.test(b)) return false;
    if (a === b) return false;

    // 任一方是管理员 → 直接算好友
    const adminFlag = await run(
      `SELECT username FROM auth_private.users
        WHERE username IN (${lit(a)}, ${lit(b)})
          AND tier IN ('super', 'advanced', 'admin')
          AND status = 'approved'`,
    );
    if (parseRows(adminFlag).length > 0) return true;

    const res = await run(
      `SELECT 1 FROM social.friends
        WHERE status = 'accepted'
          AND ((requester = ${lit(a)} AND target = ${lit(b)})
            OR (requester = ${lit(b)} AND target = ${lit(a)}))
        LIMIT 1`,
    );
    return parseRows(res).length > 0;
  },

  /**
   * 侧边栏用的「实际可聊天对象」：
   *   - 管理员/超管：所有人（除自己）
   *   - 普通用户：真好友 + 所有管理员
   */
  async listVisible(me) {
    const myTier = await tiersOfUser(me);
    const isAdmin = myTier === 'super' || myTier === 'advanced' || myTier === 'admin';

    if (isAdmin) {
      const res = await run(
        `SELECT username FROM auth_private.users
          WHERE status = 'approved' AND username <> ${lit(me)}
          ORDER BY
            CASE tier WHEN 'super' THEN 0 WHEN 'advanced' THEN 1 WHEN 'admin' THEN 2 ELSE 3 END,
            student_id`,
      );
      return parseRows(res).map((r) => r.username);
    }

    // 普通用户：真好友 + 所有管理员
    const mine = await friends.list(me);
    const adminsRes = await run(
      `SELECT username FROM auth_private.users
        WHERE status = 'approved' AND tier IN ('super', 'advanced', 'admin') AND username <> ${lit(me)}
        ORDER BY tier DESC, username`,
    );
    const admins = parseRows(adminsRes).map((r) => r.username);

    // 合并去重，管理员排前面
    const seen = new Set();
    const out = [];
    for (const u of admins) { if (!seen.has(u)) { seen.add(u); out.push(u); } }
    for (const u of mine) { if (!seen.has(u)) { seen.add(u); out.push(u); } }
    return out;
  },
};

// ---------------- 群聊 ----------------
const groups = {
  /** 建群：创建者自动入群并成为群主 */
  async create(owner, name, memberNames = []) {
    checkUsername(owner);
    const n = String(name || '').trim().slice(0, MAX_GROUP_NAME);
    if (!n) throw new Error('群名不能为空');

    const res = await run(
      `WITH ins AS (
         INSERT INTO social.groups (name, owner) VALUES (${litText(n)}, ${lit(owner)})
         RETURNING id, created_at
       ) SELECT id, created_at FROM ins`,
    );
    const row = parseRows(res)[0];
    if (!row) throw new Error('建群失败');
    const gid = Number(row.id);

    await run(
      `INSERT INTO social.group_members (group_id, username) VALUES (${gid}, ${lit(owner)})
       ON CONFLICT (group_id, username) DO NOTHING`,
    );

    // 拉初始成员（必须是建群者的好友）
    for (const m of memberNames.slice(0, MAX_GROUP_MEMBERS - 1)) {
      if (!USERNAME_RE.test(m) || m === owner) continue;
      const ok = await friends.areFriends(owner, m);
      if (!ok) continue;
      await run(
        `INSERT INTO social.group_members (group_id, username) VALUES (${gid}, ${lit(m)})
         ON CONFLICT (group_id, username) DO NOTHING`,
      );
    }
    return groups.get(gid);
  },

  /** 取群信息 */
  async get(gid) {
    const id = Number(gid);
    if (!id) return null;
    const res = await run(
      `SELECT id, name, owner, notice, extract(epoch from created_at) * 1000 AS ms
         FROM social.groups WHERE id = ${id} LIMIT 1`,
    );
    const r = parseRows(res)[0];
    if (!r) return null;
    const members = await groups.members(id);
    return {
      id: Number(r.id),
      name: r.name,
      owner: r.owner,
      notice: r.notice || '',
      at: Number(r.ms),
      members,
    };
  },

  /** 群成员 */
  async members(gid) {
    const res = await run(
      `SELECT username FROM social.group_members WHERE group_id = ${Number(gid)} ORDER BY joined_at`,
    );
    return parseRows(res).map((r) => r.username);
  },

  /** 我加入的所有群 */
  async mine(me) {
    const res = await run(
      `SELECT g.id, g.name, g.owner, g.notice,
              extract(epoch from g.created_at) * 1000 AS ms,
              (SELECT COUNT(*) FROM social.group_members m2 WHERE m2.group_id = g.id) AS n
         FROM social.groups g
         JOIN social.group_members m ON m.group_id = g.id
        WHERE m.username = ${lit(me)}
        ORDER BY g.created_at DESC`,
    );
    return parseRows(res).map((r) => ({
      id: Number(r.id),
      name: r.name,
      owner: r.owner,
      notice: r.notice || '',
      at: Number(r.ms),
      memberCount: Number(r.n || 0),
    }));
  },

  /** 拉人（群主或成员都能拉，但被拉的人必须是操作者的好友） */
  async addMember(gid, operator, username) {
    const g = await groups.get(gid);
    if (!g) throw new Error('群不存在');
    if (!g.members.includes(operator)) throw new Error('你不在这个群里');
    const ok = await friends.areFriends(operator, username);
    if (!ok) throw new Error('只能拉自己的好友进群');
    if (g.members.length >= MAX_GROUP_MEMBERS) throw new Error(`群人数上限 ${MAX_GROUP_MEMBERS}`);
    await run(
      `INSERT INTO social.group_members (group_id, username) VALUES (${Number(gid)}, ${lit(username)})
       ON CONFLICT (group_id, username) DO NOTHING`,
    );
    return groups.get(gid);
  },

  /** 踢人（仅群主） */
  async kick(gid, operator, username) {
    const g = await groups.get(gid);
    if (!g) throw new Error('群不存在');
    if (g.owner !== operator) throw new Error('只有群主能踢人');
    if (username === g.owner) throw new Error('不能踢群主');
    await run(
      `DELETE FROM social.group_members WHERE group_id = ${Number(gid)} AND username = ${lit(username)}`,
    );
    return groups.get(gid);
  },

  /** 退群 */
  async leave(gid, username) {
    const g = await groups.get(gid);
    if (!g) throw new Error('群不存在');
    if (g.owner === username) throw new Error('群主不能退群，请先解散');
    await run(
      `DELETE FROM social.group_members WHERE group_id = ${Number(gid)} AND username = ${lit(username)}`,
    );
    return true;
  },

  /** 解散（仅群主） */
  async dissolve(gid, operator) {
    const g = await groups.get(gid);
    if (!g) throw new Error('群不存在');
    if (g.owner !== operator) throw new Error('只有群主能解散');
    await run(`DELETE FROM social.group_members WHERE group_id = ${Number(gid)}`);
    await run(`DELETE FROM social.groups WHERE id = ${Number(gid)}`);
    return true;
  },

  /** 群聊的 channel 名 */
  channelOf(gid) {
    return `group:${Number(gid)}`;
  },
};

module.exports = { friends, groups };
