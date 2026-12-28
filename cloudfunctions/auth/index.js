// 云函数入口：账号（auth_private.users）、房间与聊天室（social.*）都在 PostgreSQL 里，
// 统一通过 ExecutePGSql 访问。所有写操作都先校验会话令牌。
const { handle } = require('./logic.js');
const { store } = require('./pgstore.js');
const { rooms, chat } = require('./social.js');
const { matches } = require('./matches.js');
const { admins, feedback } = require('./feedback.js');
const { games } = require('./customGames.js');
const { friends, groups } = require('./friends.js');
const { oj } = require('./oj.js');
const { pf } = require('./pathforge.js');
const contestSeed = require('./contestSeed.js');
const { tiers, aiQuota, publishQuota, TIER_LABEL, isAdminTier, isSuperTier } = require('./tiers.js');
const { publicList: aiModelList, get: aiModelGet } = require('./models.js');
const aiconv = require('./aiconv.js');

const ADMIN_USERNAME = 'bitbat';
const ROOM_GAMES = ['bomb', 'gomoku', 'racing', 'class-sim'];

/** 从令牌里取出当前用户名；无效返回 null */
function sessionUser(event, secret) {
  try {
    return require('./logic.js').verifySession(event.token, secret)?.username || null;
  } catch {
    return null;
  }
}

/** 把 action 分发到具体实现；任何未捕获异常都转成友好提示，不再抛「服务器错误」 */
/**
 * OJ 权限规则：
 *   超级管理员 / 高级管理员 / 管理员 → 可增删改 # 系列题目
 *   其他人（白银及以上，非棕名）    → 只能创建 C 系列题目，只能改自己创建的
 *   棕名                            → 不能创建任何题目
 *   删除题目                        → 仅超级管理员
 */
function ojPerm(tier) {
  const t = tier || 'bronze';
  const isMgmt = t === 'super' || t === 'advanced' || t === 'admin';
  const isSuper = t === 'super';
  const banned = t === 'brown';
  return {
    tier: t,
    canHash: isMgmt,           // 能建/改 # 系列
    canDelete: isSuper,        // 能删题目
    canCreateC: !banned,       // 能建 C 系列（棕名不行）
    canEditOthersC: isMgmt,    // 能改别人建的 C 系列
  };
}
// 匿名可读的 action（题库、题目、题解、排行、判题状态）
const OJ_PUBLIC_ACTIONS = new Set([
  'ojPing', 'ojProblems', 'ojProblem', 'ojRanking', 'ojSolutions', 'ojComments', 'ojContests',
]);

async function handleSocial(event, secret) {
  try {
    return await dispatchSocial(event, secret);
  } catch (e) {
    return { ok: false, message: '操作失败：' + (e && e.message ? e.message : '未知错误') };
  }
}

async function dispatchSocial(event, secret) {
  const { action } = event;
  const me = sessionUser(event, secret);
  if (!me && !OJ_PUBLIC_ACTIONS.has(action)) return { ok: false, message: '请先登录' };

  switch (action) {
    // ---- 房间 ----
    case 'roomCreate': {
      const game = String(event.game || '');
      if (!ROOM_GAMES.includes(game)) return { ok: false, message: '未知游戏' };
      const code = String(event.code || '').toUpperCase();
      if (!/^[A-Z0-9]{3,10}$/.test(code)) return { ok: false, message: '房间号 3–10 位字母或数字' };
      try {
        const room = await rooms.create({
          game,
          code,
          owner: me,
          title: event.title,
          passKey: event.passKey,
        });
        return { ok: true, room };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    case 'roomList': {
      const list = await rooms.list(event.game);
      return { ok: true, rooms: list };
    }
    case 'roomJoin': {
      const code = String(event.code || '').toUpperCase();
      const room = await rooms.get(code);
      if (!room) return { ok: false, message: '房间不存在' };
      // 有密钥：密钥正确即可直接加入；无密钥：需要房主批准
      if (room.passKey) {
        if (String(event.passKey || '') !== room.passKey) return { ok: false, message: '密钥错误' };
        const seat = room.owner === me ? 'player1' : await rooms.approve(room.id, me);
        if (!seat) return { ok: false, message: '房间已满' };
        await rooms.setStatus(code, 'playing');
        return { ok: true, room, seat, approved: true };
      }
      if (room.owner === me) {
        return { ok: true, room, seat: 'player1', approved: true };
      }
      const seat = await rooms.approve(room.id, me);
      if (!seat) return { ok: false, message: '房间已满' };
      return { ok: true, room, seat, approved: true, message: '已加入' };
    }
    case 'roomApprove': {
      const code = String(event.code || '').toUpperCase();
      const room = await rooms.get(code);
      if (!room) return { ok: false, message: '房间不存在' };
      if (room.owner !== me) return { ok: false, message: '只有房主可以批准' };
      const seat = await rooms.approve(room.id, String(event.username || ''));
      if (!seat) return { ok: false, message: '房间已满' };
      return { ok: true, seat };
    }
    case 'roomLeave': {
      const code = String(event.code || '').toUpperCase();
      const room = await rooms.get(code);
      if (!room) return { ok: false, message: '房间不存在' };
      await rooms.removeMember(room.id, me);
      return { ok: true };
    }
    case 'roomMembers': {
      const code = String(event.code || '').toUpperCase();
      const room = await rooms.get(code);
      if (!room) return { ok: false, message: '房间不存在' };
      return { ok: true, members: await rooms.members(room.id) };
    }

    // ---- 聊天室 ----
    case 'chatSend': {
      const body = String(event.body || '');
      const attachments = Array.isArray(event.attachments) ? event.attachments : [];
      if (!body.trim() && !attachments.length) return { ok: false, message: '消息为空' };
      if (body.length > 20000) return { ok: false, message: '消息过长（最多 20000 字）' };
      if (attachments.length > 6) return { ok: false, message: '一条消息最多 6 个文件' };
      const to = event.to ? String(event.to) : '';
      const groupId = event.groupId ? Number(event.groupId) : 0;
      let channel = 'public';

      if (groupId) {
        // 群聊：必须是群成员
        const g = await groups.get(groupId);
        if (!g) return { ok: false, message: '群不存在' };
        if (!g.members.includes(me)) return { ok: false, message: '你不在这个群里' };
        channel = groups.channelOf(groupId);
      } else if (to) {
        if (to === me) return { ok: false, message: '不能给自己发私聊' };
        const exists = await store.findUser(to);
        if (!exists) return { ok: false, message: '对方不存在' };
        // 只有好友之间能私聊
        const isFriend = await friends.areFriends(me, to);
        if (!isFriend) return { ok: false, message: '你们还不是好友，先去加好友' };
        channel = chat.dmChannel(me, to);
      }
      try {
        const saved = await chat.send({ channel, sender: me, body, format: event.format, attachments });
        return { ok: true, message: saved };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    case 'chatFile': {
      try {
        const f = await chat.file(Number(event.id));
        return { ok: true, file: f };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    case 'chatFetch': {
      const to = event.to ? String(event.to) : '';
      const groupId = event.groupId ? Number(event.groupId) : 0;
      let channel = 'public';
      if (groupId) {
        const g = await groups.get(groupId);
        if (!g) return { ok: false, message: '群不存在' };
        if (!g.members.includes(me)) return { ok: false, message: '你不在这个群里' };
        channel = groups.channelOf(groupId);
      } else if (to) {
        // 不是好友就看不到私聊内容
        const isFriend = await friends.areFriends(me, to);
        if (!isFriend) return { ok: false, message: '你们还不是好友' };
        channel = chat.dmChannel(me, to);
      }
      const messages = await chat.since(channel, event.after || 0, event.limit || 100);
      return { ok: true, channel, messages };
    }

    // ---- 轮询式联机对战（不需要常驻 WebSocket 服务） ----
    case 'matchCreate': {
      const code = String(event.code || '').toUpperCase();
      if (!/^[A-Z0-9]{3,10}$/.test(code)) return { ok: false, message: '对战号 3–10 位字母或数字' };
      if (!['bomb', 'gomoku', 'racing'].includes(String(event.game))) return { ok: false, message: '未知游戏' };
      try {
        const m = await matches.create({
          code,
          game: String(event.game),
          owner: me,
          seed: Number(event.seed) || Math.floor(Math.random() * 1e9),
          mapOrder: event.mapOrder || [0, 1, 2],
          p1Black: event.p1Black !== false,
        });
        return { ok: true, match: m };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    case 'matchJoin': {
      try {
        const m = await matches.join(String(event.code || '').toUpperCase(), me);
        return { ok: true, match: m };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    case 'matchState': {
      const m = await matches.get(String(event.code || '').toUpperCase());
      if (!m) return { ok: false, message: '对战不存在' };
      return { ok: true, match: m, me };
    }
    case 'matchList': {
      return { ok: true, matches: await matches.list(event.game) };
    }
    case 'matchCode': {
      try {
        const m = await matches.submitCode(String(event.code || '').toUpperCase(), me, event.src || '');
        return { ok: true, match: m };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    case 'matchReady': {
      try {
        const m = await matches.setReady(String(event.code || '').toUpperCase(), me, event.ready !== false);
        return { ok: true, match: m };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    case 'matchAdvance': {
      try {
        const r = await matches.advance(String(event.code || '').toUpperCase(), event.turns, event.delta);
        return { ok: true, applied: r.applied, match: r.match };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    case 'matchFinish': {
      try {
        const m = await matches.finish(String(event.code || '').toUpperCase(), event.result);
        return { ok: true, match: m };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }

    case 'matchRound': {
      try {
        const m = await matches.getWithCodes(String(event.code || '').toUpperCase(), me);
        return { ok: true, match: m };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    case 'matchLeave': {
      try {
        await matches.leave(String(event.code || '').toUpperCase(), me);
        return { ok: true };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    case 'matchMine': {
      return { ok: true, matches: await matches.mine(me, event.game) };
    }

    // ---- 反馈 ----
    case 'feedbackAdd': {
      try {
        const r = await feedback.add({
          sender: me,
          game: String(event.game || 'home'),
          body: event.body,
          contact: event.contact,
        });
        return { ok: true, feedback: r };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    case 'feedbackMy': {
      return { ok: true, items: await feedback.list(event.status, me) };
    }
    // ---- 管理员：审核权限 ----
    case 'adminWhoAmI': {
      // 以 users.tier 为唯一真相（social.admins 只留作历史记录）
      const tier = await tiers.of(me);
      // 高级管理员(advanced)与超管权限一致，仅 AI 额度不同（400 点）
      const isSuper = tier === 'super' || tier === 'advanced';
      const isAdmin = isSuper || tier === 'admin';
      return {
        ok: true,
        username: me,
        role: isSuper ? (tier === 'advanced' ? 'advanced' : 'super') : (isAdmin ? 'admin' : null),
        tier: tier || 'bronze',
        isAdmin,
        isSuper,
      };
    }
    case 'feedbackList': {
      if (!(await admins.roleOf(me))) return { ok: false, message: '需要管理员权限' };
      return { ok: true, items: await feedback.list(event.status) };
    }
    case 'feedbackReview': {
      if (!(await admins.roleOf(me))) return { ok: false, message: '需要管理员权限' };
      try {
        const ok2 = await feedback.setStatus(event.id, String(event.status || 'done'), event.reply);
        if (!ok2) return { ok: false, message: '反馈不存在' };
        return { ok: true };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    // ---- 超级管理员：管理员增删改 ----
    case 'adminList': {
      if (!(await admins.roleOf(me))) return { ok: false, message: '需要管理员权限' };
      return { ok: true, admins: await admins.list() };
    }
    case 'adminAdd': {
      if ((await admins.roleOf(me)) !== 'super') return { ok: false, message: '需要超级管理员权限' };
      try {
        const list = await admins.add(String(event.username || ''), String(event.role || 'admin'), me);
        return { ok: true, admins: list };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    case 'adminRemove': {
      if ((await admins.roleOf(me)) !== 'super') return { ok: false, message: '需要超级管理员权限' };
      try {
        const list = await admins.remove(String(event.username || ''));
        return { ok: true, admins: list };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    case 'adminSetRole': {
      if ((await admins.roleOf(me)) !== 'super') return { ok: false, message: '需要超级管理员权限' };
      try {
        const list = await admins.setRole(String(event.username || ''), String(event.role || 'admin'));
        return { ok: true, admins: list };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }

    // ---- 自定义游戏（青铜及以上都能做，发布需审核） ----
    case 'gameList': {
      // 只返回「已发布 + 已通过」的游戏
      return { ok: true, games: await games.list({ onlyVisible: true }) };
    }
    case 'gameMine': {
      return { ok: true, games: await games.listMine(me) };
    }
    case 'gamePending': {
      if (!isAdminTier(await tiers.of(me))) return { ok: false, message: '需要管理员权限' };
      return { ok: true, games: await games.listPendingReview() };
    }
    case 'gameGet': {
      try {
        const g = await games.get(String(event.slug || ''));
        if (!g) return { ok: false, message: '游戏不存在' };
        const tier = await tiers.of(me);
        const isAdmin = isAdminTier(tier);
        const isOwner = g.author === me;
        const visible = g.published && g.review === 'approved';
        // 作者和管理员能看未通过审核的；其他人不行
        if (!visible && !isAdmin && !isOwner) return { ok: false, message: '游戏尚未上架' };
        if (visible) await games.bumpPlay(g.slug);
        return { ok: true, game: g, isAdmin, isOwner, tier };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    case 'gameSave': {
      try {
        const tier = await tiers.of(me);
        const isAdmin = isAdminTier(tier);
        // 棕名不能做游戏
        if (tier === 'brown' || !tier) return { ok: false, message: '你当前等级不能制作游戏' };

        const slug = String(event.slug || '');
        const published = event.published !== false;
        // 检查是否是新游戏（用于发布配额）
        const existRes = await games.get(slug);
        const isNew = !existRes;

        // 发布要消耗配额（草稿不消耗）
        if (published && !isAdmin) {
          const wasPublished = existRes && existRes.published;
          if (!wasPublished) {
            // 从「未发布」变成「已发布」才扣配额
            await publishQuota.consume(me);
          }
        }

        const g = await games.save({
          slug,
          title: event.title,
          description: event.description,
          html: event.html,
          icon: event.icon,
          published,
          operator: me,
          canPublishDirectly: isAdmin,
        });
        const quota = await publishQuota.status(me);
        return {
          ok: true,
          game: g,
          isNew,
          needsReview: !isAdmin && published,
          quota,
        };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    case 'gameDelete': {
      try {
        const tier = await tiers.of(me);
        const ok2 = await games.remove(String(event.slug || ''), me, isSuperTier(tier));
        if (!ok2) return { ok: false, message: '游戏不存在' };
        return { ok: true };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    case 'gameReview': {
      const reviewerTier = await tiers.of(me);
      if (!isAdminTier(reviewerTier)) return { ok: false, message: '需要管理员权限' };
      try {
        const g = await games.review(
          String(event.slug || ''),
          String(event.decision || 'approved'),
          me,
        );
        return { ok: true, game: g };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }

    // ---- 用户管理（仅超管） ----
    case 'userDelete': {
      const myTier = await tiers.of(me);
      if (!isSuperTier(myTier)) return { ok: false, message: '需要超级管理员权限' };
      const target = String(event.username || '');
      if (target === me) return { ok: false, message: '不能删除自己' };
      const tTier = await tiers.of(target);
      if (tTier === 'super') return { ok: false, message: '不能删除超级管理员' };
      if (!tTier) return { ok: false, message: '用户不存在' };
      try {
        const existed = await store.deleteUser(target);
        if (!existed) return { ok: false, message: '用户不存在' };
        return { ok: true };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    case 'userSetStudentId': {
      const myTier = await tiers.of(me);
      if (!isSuperTier(myTier)) return { ok: false, message: '需要超级管理员权限' };
      try {
        const target = String(event.username || '');
        const sid = String(event.studentId || '').trim().slice(0, 20);
        if (!sid) return { ok: false, message: '学号不能为空' };
        await store.setStudentId(target, sid);
        return { ok: true };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }

    // ---- 好友 ----
    case 'friendRequest': {
      try {
        const r = await friends.request(me, String(event.username || ''));
        return { ok: true, ...r };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'friendAccept': {
      try {
        await friends.accept(me, String(event.username || ''));
        return { ok: true, friends: await friends.list(me) };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'friendReject': {
      try {
        await friends.reject(me, String(event.username || ''));
        return { ok: true };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'friendRemove': {
      try {
        await friends.remove(me, String(event.username || ''));
        return { ok: true, friends: await friends.list(me) };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'friendList': {
      return {
        ok: true,
        friends: await friends.list(me),
        visible: await friends.listVisible(me),   // 侧边栏实际显示的人（含管理员）
        incoming: await friends.incoming(me),
        outgoing: await friends.outgoing(me),
      };
    }

    // ---- 群聊 ----
    case 'groupCreate': {
      try {
        const g = await groups.create(me, event.name, Array.isArray(event.members) ? event.members : []);
        return { ok: true, group: g };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'groupList': {
      return { ok: true, groups: await groups.mine(me) };
    }
    case 'groupGet': {
      const g = await groups.get(Number(event.groupId) || 0);
      if (!g) return { ok: false, message: '群不存在' };
      if (!g.members.includes(me)) return { ok: false, message: '你不在这个群里' };
      return { ok: true, group: g };
    }
    case 'groupAdd': {
      try {
        const g = await groups.addMember(Number(event.groupId) || 0, me, String(event.username || ''));
        return { ok: true, group: g };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'groupKick': {
      try {
        const g = await groups.kick(Number(event.groupId) || 0, me, String(event.username || ''));
        return { ok: true, group: g };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'groupLeave': {
      try {
        await groups.leave(Number(event.groupId) || 0, me);
        return { ok: true };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'groupDissolve': {
      try {
        await groups.dissolve(Number(event.groupId) || 0, me);
        return { ok: true };
      } catch (e) { return { ok: false, message: e.message }; }
    }

    // ---- 用户等级 ----
    case 'tierGet': {
      try {
        const summary = await aiQuota.summary(me);
        const pub = await publishQuota.status(me);
        return { ok: true, ...summary, publish: pub };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    case 'tierList': {
      if (!isAdminTier(await tiers.of(me))) return { ok: false, message: '需要管理员权限' };
      return { ok: true, users: await tiers.list() };
    }
    case 'tierSet': {
      const myTier = await tiers.of(me);
      if (!isSuperTier(myTier)) return { ok: false, message: '需要超级管理员权限' };
      try {
        const t = await tiers.set(String(event.username || ''), String(event.tier || ''), me);
        return { ok: true, tier: t };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }

    // ---- AI 额度与模型 ----
    case 'aiModels': {
      try {
        const summary = await aiQuota.summary(me);
        const list = aiModelList().map((m) => ({
          ...m,
          // 买得起 = 剩余点数 >= 价格，或者无限额度
          affordable: summary.unlimited || summary.left >= m.cost,
        }));
        return { ok: true, models: list, ...summary };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    case 'aiDeduct': {
      try {
        const model = aiModelGet(String(event.modelId || ''));
        if (!model) return { ok: false, message: '未知模型' };
        const r = await aiQuota.deduct(me, model.cost);
        return { ok: true, ...r, cost: model.cost, modelId: model.id };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    case 'aiRefund': {
      try {
        const model = aiModelGet(String(event.modelId || ''));
        if (!model) return { ok: false, message: '未知模型' };
        await aiQuota.refund(me, model.cost);
        const summary = await aiQuota.summary(me);
        return { ok: true, ...summary };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }

    // ---- AI 历史（按对话取消息） ----
    case 'aiHistory': {
      try {
        const { run: pgRun, parseRows: pgRows } = require('./social.js');
        const convId = Number(event.convId) || 0;
        const res = await pgRun(
          `SELECT id, role, content, model, extract(epoch from created_at) * 1000 AS ms
             FROM social.ai_history
            WHERE username = '${String(me).replace(/'/g, "''")}' AND conv_id = ${convId}
            ORDER BY id ASC LIMIT 400`,
        );
        const rows2 = pgRows(res).map((r) => ({
          id: Number(r.id),
          role: r.role,
          content: r.content,
          model: r.model || '',
          at: Number(r.ms),
        }));
        return { ok: true, history: rows2 };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }

    // ---- AI 多会话：每个用户最多保存 3 条对话 ----
    case 'aiConvs': {
      try {
        return { ok: true, convs: await aiconv.list(me) };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    case 'aiConvCreate': {
      try {
        const r = await aiconv.create(me);
        return { ok: true, conv: r.conv, dropped: r.dropped, convs: r.convs };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }
    case 'aiConvDelete': {
      try {
        await aiconv.remove(me, Number(event.id) || 0);
        return { ok: true, convs: await aiconv.list(me) };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }

    case 'aiClear': {
      try {
        const { run: pgRun } = require('./social.js');
        await pgRun(`DELETE FROM social.ai_history WHERE username = '${String(me).replace(/'/g, "''")}'`);
        return { ok: true };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }

    // ---- AI 连通性自检 ----
    case 'aiPing': {
      try {
        // AI_MODEL_PING 可以填内部 id（dsflasheco）也可以直接填真实模型名（deepseek-v4.1-flash-eco）
        const pingVal = process.env.AI_MODEL_PING || 'dsflasheco';
        let model = aiModelGet(pingVal);
        if (!model) {
          // 当作真实模型名处理
          const found = require('./models.js').MODELS.find((m) => m.model === pingVal);
          model = found || { model: pingVal, effort: 'medium' };
        }
        const url = (process.env.AI_BASE_URL || '').replace(/\/$/, '') + '/chat/completions';
        const resp = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + (process.env.AI_API_KEY || ''),
          },
          body: JSON.stringify({
            model: model.model,
            messages: [{ role: 'user', content: '只回答两个字：正常' }],
            max_tokens: 100,
            reasoning_effort: model.effort,
          }),
        });
        if (!resp.ok) {
          const t = await resp.text();
          return { ok: false, message: `网关返回 ${resp.status}：${t.slice(0, 200)}` };
        }
        const j = await resp.json();
        const text = j?.choices?.[0]?.message?.content || '';
        return {
          ok: true,
          reply: text.slice(0, 100),
          usedModel: j.model || model.model,
          hasBaseUrl: !!process.env.AI_BASE_URL,
          hasKey: !!process.env.AI_API_KEY,
        };
      } catch (e) {
        return { ok: false, message: e.message };
      }
    }

    // ================= OJ =================
    case 'ojPing': {
      try { return { ok: true, ...(await oj.ping()) }; }
      catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojProblems': {
      try {
        const tier = await tiers.of(me);
        const perm = ojPerm(tier);
        const list = await oj.problems.list(perm.canHash);
        return {
          ok: true, list,
          languages: oj.LANGUAGES,
          difficulties: oj.DIFF_BANDS.map((b) => ({
            key: b.key, label: b.label, color: b.color,
            min: b.min, max: b.max,
          })),
          perm,
        };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojProblem': {
      try {
        const tier = await tiers.of(me);
        const perm = ojPerm(tier);
        const p = await oj.problems.get(String(event.slug || ''), perm.canHash);
        return { ok: true, problem: p, perm };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojContestPool': {
      try {
        const perm = ojPerm(await tiers.of(me));
        if (!perm.canHash) return { ok: false, message: '需要管理员权限' };
        return { ok: true, list: await oj.problems.contestPool() };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojSeedContest': {
      try {
        if (!isSuperTier(await tiers.of(me))) return { ok: false, message: '需要超级管理员权限' };
        return await contestSeed.seed({});
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojProblemSave': {
      try {
        const perm = ojPerm(await tiers.of(me));
        if (!perm.canHash && !perm.canCreateC) {
          return { ok: false, message: '你当前等级不能创建或编辑题目' };
        }
        const r = await oj.problems.save(event.problem || {}, me, perm);
        return { ok: true, ...r };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojProblemDelete': {
      try {
        const perm = ojPerm(await tiers.of(me));
        await oj.problems.remove(String(event.slug || ''), perm);
        return { ok: true };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'pfCreate': {
      try {
        const r = await pf.create({ username: me, levelId: String(event.levelId || 'l1') });
        return r;
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'pfJoin': {
      try {
        const r = await pf.join({ username: me, code: String(event.code || '') });
        return r;
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'pfSync': {
      try {
        const r = await pf.sync({
          username: me,
          code: String(event.code || ''),
          state: event.state || null,
          spawns: Array.isArray(event.spawns) ? event.spawns : [],
          paused: typeof event.paused === 'boolean' ? event.paused : undefined,
          winner: event.winner ? String(event.winner) : '',
          status: event.status ? String(event.status) : '',
          levelId: event.levelId ? String(event.levelId) : '',
        });
        return r;
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'pfGet': {
      try {
        return await pf.get({ username: me, code: String(event.code || '') });
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'pfLeave': {
      try {
        return await pf.leave({ username: me, code: String(event.code || '') });
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojRun': {
      try {
        if (!me) return { ok: false, message: '请先登录后再自测' };
        const r = await oj.submissions.run({
          username: me,
          language: String(event.language || 'cpp'),
          source: String(event.source || ''),
          input: String(event.input == null ? '' : event.input),
          timeLimit: Number(event.timeLimit) || 1000,
        });
        return r;
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojApplyScores': {
      try {
        if (!isSuperTier(await tiers.of(me))) return { ok: false, message: '需要超级管理员权限' };
        const r = await oj.applyScores(event.scores || {});
        return { ok: true, ...r };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojMigrateDifficulty': {
      try {
        if (!isSuperTier(await tiers.of(me))) return { ok: false, message: '需要超级管理员权限' };
        const r = await oj.migrateDifficulty();
        return { ok: true, ...r };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojGenerateOutputs': {
      try {
        const perm = ojPerm(await tiers.of(me));
        if (!perm.canHash && !perm.canCreateC) {
          return { ok: false, message: '你当前等级不能生成测试点' };
        }
        const r = await oj.generateOutputs({
          reference: String(event.reference || ''),
          lang: String(event.language || 'cpp'),
          inputs: Array.isArray(event.inputs) ? event.inputs.map((x) => String(x)) : [],
        });
        return r;
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojInferVars': {
      try {
        const perm = ojPerm(await tiers.of(me));
        if (!perm.canHash && !perm.canCreateC) {
          return { ok: false, message: '你当前等级不能生成测试点' };
        }
        const r = await oj.inferVars({ code: String(event.code || '') });
        return r;
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojGenerateTests': {
      try {
        const perm = ojPerm(await tiers.of(me));
        if (!perm.canHash && !perm.canCreateC) {
          return { ok: false, message: '你当前等级不能生成测试点' };
        }
        const r = await oj.generateTests({
          reference: String(event.reference || ''),
          lang: String(event.language || 'cpp'),
          spec: event.spec || {},
          count: Number(event.count) || 10,
          timeLimit: Number(event.timeLimit) || oj.DEFAULT_TIME_LIMIT,
        });
        return r;
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojSubmit': {
      try {
        const r = await oj.submissions.submit({
          username: me,
          slug: String(event.slug || ''),
          language: String(event.language || 'cpp'),
          source: String(event.source || ''),
          contestSlug: String(event.contestSlug || ''),
        });
        return { ok: true, submission: r };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojMySubmissions': {
      try {
        const list = await oj.submissions.mine(me, Number(event.limit) || 30);
        return { ok: true, list };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojProblemSubmissions': {
      try {
        if (!isAdminTier(await tiers.of(me))) return { ok: false, message: '需要管理员权限' };
        const list = await oj.submissions.byProblem(String(event.slug || ''), Number(event.limit) || 50);
        return { ok: true, list };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojSubmission': {
      try {
        const tier = await tiers.of(me);
        const s = await oj.submissions.get(Number(event.id), me, isAdminTier(tier));
        return { ok: true, submission: s };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojRanking': {
      try {
        const board = await oj.ranking.board(Number(event.limit) || 100);
        return { ok: true, ...board };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojSolutions': {
      try {
        const list = await oj.community.listSolutions(String(event.slug || ''));
        return { ok: true, list };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojAddSolution': {
      try {
        await oj.community.addSolution(String(event.slug || ''), me, String(event.content || ''));
        return { ok: true };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojLikeSolution': {
      try {
        const likes = await oj.community.likeSolution(Number(event.id), me);
        return { ok: true, likes };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojComments': {
      try {
        const list = await oj.community.listComments(String(event.slug || ''));
        return { ok: true, list };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojAddComment': {
      try {
        await oj.community.addComment(String(event.slug || ''), me, String(event.content || ''));
        return { ok: true };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojContests': {
      try {
        const list = await oj.contests.list();
        return { ok: true, list };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojContestCreate': {
      try {
        if (!isAdminTier(await tiers.of(me))) return { ok: false, message: '需要管理员权限' };
        await oj.contests.create({
          slug: String(event.slug || ''),
          title: String(event.title || ''),
          startsAt: Number(event.startsAt) || 0,
          endsAt: Number(event.endsAt) || 0,
          problems: event.problems || [],
        }, me);
        return { ok: true };
      } catch (e) { return { ok: false, message: e.message }; }
    }
    case 'ojContestBoard': {
      try {
        const list = await oj.contests.board(String(event.slug || ''));
        return { ok: true, list };
      } catch (e) { return { ok: false, message: e.message }; }
    }

    default:
      return { ok: false, message: '未知操作' };
  }
}

exports.main = async (event = {}) => {
  try {
    const secret = process.env.AUTH_SECRET || '';
    const socialActions = new Set([
      'roomCreate', 'roomList', 'roomJoin', 'roomApprove', 'roomLeave', 'roomMembers',
      'chatSend', 'chatFetch', 'chatFile',
      'matchCreate', 'matchJoin', 'matchState', 'matchList', 'matchCode',
      'matchReady', 'matchAdvance', 'matchFinish', 'matchRound', 'matchLeave', 'matchMine',
      'feedbackAdd', 'feedbackMy', 'feedbackList', 'feedbackReview',
      'adminWhoAmI', 'adminList', 'adminAdd', 'adminRemove', 'adminSetRole',
      'gameList', 'gameMine', 'gamePending', 'gameGet', 'gameSave', 'gameDelete', 'gameReview',
      'userDelete', 'userSetStudentId',
      'friendRequest', 'friendAccept', 'friendReject', 'friendRemove', 'friendList',
      'groupCreate', 'groupList', 'groupGet', 'groupAdd', 'groupKick', 'groupLeave', 'groupDissolve',
      'tierGet', 'tierList', 'tierSet',
      'aiModels', 'aiDeduct', 'aiRefund', 'aiHistory', 'aiClear', 'aiPing',
      'aiConvs', 'aiConvCreate', 'aiConvDelete',
      'ojPing', 'ojProblems', 'ojProblem', 'ojProblemSave', 'ojProblemDelete',
      'ojSubmit', 'ojMySubmissions', 'ojProblemSubmissions', 'ojSubmission',
      'ojRanking', 'ojSolutions', 'ojAddSolution', 'ojLikeSolution',
      'ojComments', 'ojAddComment', 'ojContests', 'ojContestCreate', 'ojContestBoard',
      'ojGenerateTests', 'ojGenerateOutputs', 'ojMigrateDifficulty', 'ojApplyScores', 'ojInferVars', 'ojRun', 'ojContestPool', 'ojSeedContest', 'pfCreate', 'pfJoin', 'pfSync', 'pfGet', 'pfLeave',
    ]);
    if (socialActions.has(event.action)) {
      return await handleSocial(event, secret);
    }
    // 审核类操作额外传入「是否为管理员」的查询函数（权限来自 social.admins 表）
    return await handle(event, store, { secret, isAdmin: async (u) => !!(await admins.roleOf(u)) });
  } catch (e) {
    return { ok: false, message: '服务器错误：' + e.message };
  }
};

module.exports.ADMIN_USERNAME = ADMIN_USERNAME;
