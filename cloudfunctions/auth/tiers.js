// 用户等级（六档）与 AI 额度、游戏发布配额。
//
// 等级：super（超管） / admin（管理员） / gold（黄金） / silver（白银） / bronze（青铜） / brown（棕名）
// 真相来源是 auth_private.users.tier；social.admins 仅保留作为「谁授予了谁」的历史记录。
const { run, parseRows } = require('./social.js');

const USERNAME_RE = /^[A-Za-z0-9_\u4e00-\u9fa5]{2,20}$/;

const TIERS = ['super', 'advanced', 'admin', 'gold', 'silver', 'bronze', 'brown'];

const TIER_LABEL = {
  super: '超级管理员',
  advanced: '高级管理员',
  admin: '管理员',
  gold: '黄金用户',
  silver: '白银用户',
  bronze: '青铜用户',
  brown: '棕名',
};

/** 每日 AI 额度（点）；0 表示没有 AI 权限 */
const DAILY_QUOTA = {
  super: Infinity,
  advanced: 400,
  admin: 150,
  gold: 50,
  silver: 20,
  bronze: 0,
  brown: 0,
};

/** 游戏发布配额：{ 每周期次数, 周期类型 } */
const PUBLISH_QUOTA = {
  super: { count: Infinity, period: 'none' },
  advanced: { count: Infinity, period: 'none' },
  admin: { count: Infinity, period: 'none' },
  gold: { count: 1, period: 'week' },
  silver: { count: 1, period: 'week' },
  bronze: { count: 1, period: 'month' },
  brown: { count: 0, period: 'none' },
};

/** 是否具备 AI 权限 */
const canUseAi = (tier) => (DAILY_QUOTA[tier] || 0) > 0;
/** 是否管理员及以上 */
const isAdminTier = (tier) => tier === 'super' || tier === 'advanced' || tier === 'admin';
/** 是否超管 */
// 高级管理员与超管权限相同，仅 AI 额度不同(400 vs 无限)
const isSuperTier = (tier) => tier === 'super' || tier === 'advanced';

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

// ---------------- 时区与周期 ----------------
/** 今天的日期串（北京时间，YYYY-MM-DD） */
function todayCN() {
  const now = new Date(Date.now() + 8 * 3600 * 1000);
  return now.toISOString().slice(0, 10);
}

/** ISO 周串，例如 2026-W48（北京时间） */
function isoWeekCN() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** 月份串，例如 2026-11 */
function monthCN() {
  return todayCN().slice(0, 7);
}

/** 按档位算出当前周期的 key */
function periodKey(tier) {
  const q = PUBLISH_QUOTA[tier] || { period: 'none' };
  if (q.period === 'week') return isoWeekCN();
  if (q.period === 'month') return monthCN();
  return '';
}

// ---------------- 等级 ----------------
const tiers = {
  /** 读某个用户的等级；不存在返回 null */
  async of(username) {
    if (!username || !USERNAME_RE.test(username)) return null;
    const res = await run(`SELECT tier FROM auth_private.users WHERE username = ${lit(username)} LIMIT 1`);
    const r = parseRows(res)[0];
    return r ? (r.tier || 'bronze') : null;
  },

  /** 超管改别人的等级 */
  async set(username, tier, operator) {
    checkUsername(username);
    if (!TIERS.includes(tier)) throw new Error('非法等级');
    const cur = await tiers.of(username);
    if (!cur) throw new Error('用户不存在');
    // 不允许改自己的等级（防止超管把自己降级后锁死）
    if (username === operator) throw new Error('不能修改自己的等级');
    await run(`UPDATE auth_private.users SET tier = ${lit(tier)} WHERE username = ${lit(username)}`);
    return tiers.of(username);
  },

  /** 列出所有用户及等级 */
  async list() {
    const res = await run(
      `SELECT username, student_id, grp, tier, status
         FROM auth_private.users
        WHERE status = 'approved'
        ORDER BY
          CASE tier WHEN 'super' THEN 0 WHEN 'advanced' THEN 1 WHEN 'admin' THEN 2 WHEN 'gold' THEN 3
                    WHEN 'silver' THEN 4 WHEN 'bronze' THEN 5 ELSE 6 END,
          student_id`,
    );
    return parseRows(res).map((r) => ({
      username: r.username,
      studentId: r.student_id,
      grp: r.grp,
      tier: r.tier || 'bronze',
      tierLabel: TIER_LABEL[r.tier || 'bronze'],
    }));
  },
};

// ---------------- AI 额度 ----------------
const aiQuota = {
  /** 查今日已用点数 */
  async used(username) {
    const res = await run(
      `SELECT points FROM social.ai_usage WHERE username = ${lit(username)} AND day = ${lit(todayCN())} LIMIT 1`,
    );
    const r = parseRows(res)[0];
    return r ? Number(r.points) : 0;
  },

  /** 汇总：等级 / 上限 / 已用 / 剩余 / 是否有权限 */
  async summary(username) {
    const tier = (await tiers.of(username)) || 'bronze';
    const limit = DAILY_QUOTA[tier] ?? 0;
    const used = await aiQuota.used(username);
    const unlimited = limit === Infinity;
    return {
      tier,
      tierLabel: TIER_LABEL[tier] || tier,
      limit: unlimited ? -1 : limit,
      used,
      left: unlimited ? -1 : Math.max(0, limit - used),
      canUseAi: canUseAi(tier),
      unlimited,
    };
  },

  /**
   * 扣点（调用模型之前）。返回 { ok, left } 或抛错。
   * 用 UPDATE ... WHERE 做原子加，避免并发超扣。
   */
  async deduct(username, cost) {
    const c = Math.max(0, Math.floor(Number(cost) || 0));
    if (!c) throw new Error('点数无效');
    const tier = (await tiers.of(username)) || 'bronze';
    const limit = DAILY_QUOTA[tier] ?? 0;
    if (!canUseAi(tier)) throw new Error('你当前等级没有 AI 额度');
    if (limit === Infinity) {
      // 超管：只记账，不限量
      await run(
        `INSERT INTO social.ai_usage (username, day, points) VALUES (${lit(username)}, ${lit(todayCN())}, ${c})
         ON CONFLICT (username, day) DO UPDATE SET points = social.ai_usage.points + ${c}`,
      );
      return { ok: true, left: -1, unlimited: true };
    }
    // 原子判断 + 累加：只有累加后不超过上限才成功
    const res = await run(
      `WITH upd AS (
         UPDATE social.ai_usage
            SET points = points + ${c}
          WHERE username = ${lit(username)} AND day = ${lit(todayCN())} AND points + ${c} <= ${limit}
         RETURNING points
       ) SELECT points FROM upd`,
    );
    const r = parseRows(res)[0];
    if (r) return { ok: true, left: limit - Number(r.points), unlimited: false };
    // 没有行被更新：可能是记录不存在（首次）或余额不足
    const exist = await aiQuota.used(username);
    if (exist + c <= limit) {
      await run(
        `INSERT INTO social.ai_usage (username, day, points) VALUES (${lit(username)}, ${lit(todayCN())}, ${c})
         ON CONFLICT (username, day) DO UPDATE SET points = social.ai_usage.points + ${c}`,
      );
      return { ok: true, left: limit - (exist + c), unlimited: false };
    }
    throw new Error(`点数不足：需要 ${c} 点，今天还剩 ${Math.max(0, limit - exist)} 点`);
  },

  /** 退点（模型调用失败时回滚） */
  async refund(username, cost) {
    const c = Math.max(0, Math.floor(Number(cost) || 0));
    if (!c) return;
    await run(
      `UPDATE social.ai_usage SET points = GREATEST(0, points - ${c})
        WHERE username = ${lit(username)} AND day = ${lit(todayCN())}`,
    );
  },
};

// ---------------- 发布配额 ----------------
const publishQuota = {
  /**
   * 检查并消耗一次发布配额。
   * 超管/管理员直接通过（不记账）；其他人按周期限次。
   */
  async consume(username) {
    const tier = (await tiers.of(username)) || 'bronze';
    const q = PUBLISH_QUOTA[tier] || { count: 0, period: 'none' };
    if (q.count === Infinity) return { ok: true, unlimited: true, left: -1 };
    if (q.count <= 0) throw new Error('你当前等级不能发布游戏');
    const period = periodKey(tier);
    if (!period) throw new Error('内部错误：无法确定发布周期');

    const res = await run(
      `WITH upd AS (
         UPDATE social.publish_quota SET used = used + 1
          WHERE username = ${lit(username)} AND period = ${lit(period)} AND used + 1 <= ${q.count}
         RETURNING used
       ) SELECT used FROM upd`,
    );
    const r = parseRows(res)[0];
    if (r) return { ok: true, left: q.count - Number(r.used), period, unlimited: false };

    const existRes = await run(
      `SELECT used FROM social.publish_quota WHERE username = ${lit(username)} AND period = ${lit(period)} LIMIT 1`,
    );
    const exist = parseRows(existRes)[0];
    const used = exist ? Number(exist.used) : 0;
    if (used + 1 > q.count) {
      const word = q.period === 'week' ? '本周' : '本月';
      throw new Error(`${word}的发布机会已用完（${q.count} 次/${q.period === 'week' ? '周' : '月'}）`);
    }
    await run(
      `INSERT INTO social.publish_quota (username, period, used) VALUES (${lit(username)}, ${lit(period)}, 1)
       ON CONFLICT (username, period) DO UPDATE SET used = social.publish_quota.used + 1`,
    );
    return { ok: true, left: q.count - (used + 1), period, unlimited: false };
  },

  /** 只是查询，不消耗 */
  async status(username) {
    const tier = (await tiers.of(username)) || 'bronze';
    const q = PUBLISH_QUOTA[tier] || { count: 0, period: 'none' };
    if (q.count === Infinity) return { unlimited: true, left: -1, count: -1, period: 'none', tier };
    if (q.count <= 0) return { unlimited: false, left: 0, count: 0, period: 'none', tier };
    const period = periodKey(tier);
    const res = await run(
      `SELECT used FROM social.publish_quota WHERE username = ${lit(username)} AND period = ${lit(period)} LIMIT 1`,
    );
    const r = parseRows(res)[0];
    const used = r ? Number(r.used) : 0;
    return {
      unlimited: false,
      left: Math.max(0, q.count - used),
      count: q.count,
      period: q.period,
      periodKey: period,
      tier,
    };
  },
};

module.exports = {
  tiers, aiQuota, publishQuota,
  TIERS, TIER_LABEL, DAILY_QUOTA, PUBLISH_QUOTA,
  canUseAi, isAdminTier, isSuperTier,
  todayCN, isoWeekCN, monthCN,
};
