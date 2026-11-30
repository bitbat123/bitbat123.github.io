// AI 对话云函数（独立于 auth）
//
// 为什么要单独一个函数：
//   模型一次回复可能要 20–60 秒，auth 函数承担登录/聊天/联机等全部业务，
//   长请求会占住实例，让别人排队。拆开后 auth 一直是快的。
//
// 调用链：
//   前端 → auth.aiDeduct（扣点，返回 ok）
//        → ai（本函数，调模型 + 存历史）
//        → 失败时前端再调 auth.aiRefund 退点
//
// 环境变量（在 CloudBase 控制台或 set-env.ps1 里配置）：
//   AUTH_SECRET    与 auth 函数完全一致，用来验 token
//   AI_BASE_URL    OpenAI 兼容网关地址，如 https://xxx/v1
//   AI_API_KEY     网关密钥
//   AI_TIMEOUT_MS  单次请求超时，默认 600000
const { verifySession } = require('./logic.js');
const tencentcloud = require('tencentcloud-sdk-nodejs-tcb');

const ENV_ID = process.env.TCB_ENV || 'interim-toucan-d4g2tnti4470549e1';
const TcbClient = tencentcloud.tcb.v20180608.Client;
const client = new TcbClient({
  credential: {
    secretId: process.env.TCB_SECRET_ID || '',
    secretKey: process.env.TCB_SECRET_KEY || '',
  },
  region: 'ap-shanghai',
  profile: { httpProfile: { endpoint: 'tcb.tencentcloudapi.com' } },
});

async function run(sql) {
  return client.ExecutePGSql({ EnvId: ENV_ID, Sql: sql });
}
function parseRows(res) {
  return (res.Rows || []).map((r) => {
    const cols = res.Columns || [];
    const arr = JSON.parse(r);
    const o = {};
    cols.forEach((c, i) => { o[c] = arr[i]; });
    return o;
  });
}
function litText(v) {
  return `'${String(v ?? '').replace(/\u0000/g, '').replace(/'/g, "''")}'`;
}

const USERNAME_RE = /^[A-Za-z0-9_\u4e00-\u9fa5]{2,20}$/;
const MAX_INPUT = 8000;      // 单条用户输入最多 8000 字
const KEEP_HISTORY = 5;      // 只保留最近 5 条做上下文

/** 从 token 取出用户名 */
function sessionUser(token, secret) {
  try {
    return verifySession(token, secret)?.username || null;
  } catch {
    return null;
  }
}

/** 查用户等级（真相来源 users.tier） */
async function tierOf(username) {
  if (!USERNAME_RE.test(username)) return null;
  const res = await run(`SELECT tier FROM auth_private.users WHERE username = ${litText(username)} LIMIT 1`);
  const r = parseRows(res)[0];
  return r ? (r.tier || 'bronze') : null;
}

/** 取最近 N 条历史（用于拼上下文） */
async function recentHistory(username, limit = KEEP_HISTORY) {
  const res = await run(
    `SELECT role, content FROM social.ai_history
      WHERE username = ${litText(username)}
      ORDER BY id DESC LIMIT ${Number(limit) || 5}`,
  );
  return parseRows(res).reverse();
}

/** 写一条历史；超出 5 条的旧记录删掉 */
async function pushHistory(username, role, content, model) {
  await run(
    `INSERT INTO social.ai_history (username, role, content, model)
     VALUES (${litText(username)}, ${litText(role)}, ${litText(String(content).slice(0, 20000))}, ${litText(model || '')})`,
  );
  // 只保留最近 5 条
  await run(
    `DELETE FROM social.ai_history
      WHERE username = ${litText(username)}
        AND id NOT IN (
          SELECT id FROM social.ai_history
           WHERE username = ${litText(username)}
           ORDER BY id DESC LIMIT ${KEEP_HISTORY}
        )`,
  );
}

/** 调模型 */
async function callModel({ model, effort, messages, maxTokens = 4000 }) {
  const base = (process.env.AI_BASE_URL || '').replace(/\/+$/, '');
  if (!base) throw new Error('未配置 AI_BASE_URL');
  const key = process.env.AI_API_KEY || '';
  if (!key) throw new Error('未配置 AI_API_KEY');

  const body = {
    model,
    messages,
    max_tokens: maxTokens,
  };
  if (effort) body.reasoning_effort = effort;

  const timeoutMs = Number(process.env.AI_TIMEOUT_MS || 600000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const started = Date.now();
  try {
    const resp = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const elapsed = Date.now() - started;

    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      throw new Error(`模型网关返回 ${resp.status}：${String(text).slice(0, 300)}`);
    }

    const json = await resp.json();
    const choice = json?.choices?.[0];
    const text = choice?.message?.content || '';
    const usage = json?.usage || {};

    return {
      text,
      elapsed,
      usedModel: json?.model || model,
      usage: {
        prompt: usage.prompt_tokens || 0,
        completion: usage.completion_tokens || 0,
        reasoning: usage.completion_tokens_details?.reasoning_tokens || 0,
        total: usage.total_tokens || 0,
      },
      finishReason: choice?.finish_reason || '',
    };
  } finally {
    clearTimeout(timer);
  }
}

exports.main = async (event = {}) => {
  const secret = process.env.AUTH_SECRET || '';
  const action = String(event.action || 'chat');

  try {
    // ---------- 自检 ----------
    if (action === 'ping') {
      return {
        ok: true,
        hasBaseUrl: !!process.env.AI_BASE_URL,
        hasKey: !!process.env.AI_API_KEY,
        timeoutMs: Number(process.env.AI_TIMEOUT_MS || 600000),
        envId: ENV_ID,
      };
    }

    // ---------- 对话 ----------
    const me = sessionUser(event.token, secret);
    if (!me) return { ok: false, message: '请先登录' };

    const tier = await tierOf(me);
    if (!tier) return { ok: false, message: '账号异常' };
    if (tier === 'bronze' || tier === 'brown') {
      return { ok: false, message: '你当前等级没有 AI 额度' };
    }

    const modelName = String(event.model || '').trim();
    const effort = String(event.effort || '').trim();
    if (!modelName) return { ok: false, message: '未指定模型' };

    // 用户这一轮的输入
    const input = String(event.input || '').slice(0, MAX_INPUT);
    if (!input.trim()) return { ok: false, message: '内容为空' };

    // 拼上下文：最近 5 条历史 + 本轮输入
    const history = await recentHistory(me, KEEP_HISTORY);
    const messages = [];
    const systemPrompt = String(event.system || '').slice(0, 4000);
    if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
    for (const h of history) {
      if (h.role === 'user' || h.role === 'assistant') {
        messages.push({ role: h.role, content: h.content });
      }
    }
    messages.push({ role: 'user', content: input });

    // 调模型
    let result;
    try {
      result = await callModel({
        model: modelName,
        effort,
        messages,
        maxTokens: Math.min(8000, Math.max(200, Number(event.maxTokens) || 4000)),
      });
    } catch (e) {
      // 超时/网络失败：不存历史，让前端退点
      const isAbort = e.name === 'AbortError';
      return {
        ok: false,
        message: isAbort ? '模型响应超时，请重试' : e.message,
        timeout: isAbort,
        refund: true,
      };
    }

    // 存历史（用户 + 助手）
    await pushHistory(me, 'user', input, modelName);
    await pushHistory(me, 'assistant', result.text, result.usedModel);

    return {
      ok: true,
      reply: result.text,
      usedModel: result.usedModel,
      elapsed: result.elapsed,
      usage: result.usage,
      finishReason: result.finishReason,
      empty: !result.text.trim(),
    };
  } catch (e) {
    return { ok: false, message: '服务器错误：' + e.message };
  }
};
