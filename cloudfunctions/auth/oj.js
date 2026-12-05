// OJ 后端：题目 / 提交 / 判题 / 排行榜 / 题解 / 比赛
// 判题走 Judge0（默认公共实例 ce.judge0.com，可通过环境变量 JUDGE0_URL 换成自建实例）
const https = require('https');
const http = require('http');
const { URL } = require('url');
const { run, parseRows } = require('./social.js');

// ---------------- 配置 ----------------
function judge0Base() {
  return (process.env.JUDGE0_URL || 'https://ce.judge0.com').replace(/\/+$/, '');
}
function judge0Token() {
  return process.env.JUDGE0_TOKEN || '';
}

// 语言白名单：name → judge0 language_id
const LANGUAGES = [
  { id: 54, key: 'cpp', name: 'C++ (GCC 9.2.0)', short: 'C++', ext: 'cpp' },
  { id: 50, key: 'c', name: 'C (GCC 9.2.0)', short: 'C', ext: 'c' },
  { id: 71, key: 'python', name: 'Python (3.8.1)', short: 'Python', ext: 'py' },
  { id: 62, key: 'java', name: 'Java (OpenJDK 13.0.1)', short: 'Java', ext: 'java' },
];
const LANG_BY_KEY = new Map(LANGUAGES.map((l) => [l.key, l]));

// ---------------- 工具 ----------------
function lit(v) {
  const s = String(v ?? '');
  return `'${s.replace(/\u0000/g, '').replace(/'/g, "''")}'`;
}
function litJson(v) {
  return `'${JSON.stringify(v ?? null).replace(/'/g, "''")}'::jsonb`;
}
function checkSlug(s) {
  if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(String(s || ''))) throw new Error('题目标识只能是小写字母、数字、连字符');
  return s;
}
function todayCN() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

/** HTTP 请求（Node 原生，避免额外依赖） */
function httpRequest(urlStr, { method = 'GET', headers = {}, body = null, timeout = 20000 } = {}) {
  return new Promise((resolve) => {
    let u;
    try { u = new URL(urlStr); } catch (e) { resolve({ status: 0, body: 'BAD_URL', headers: {} }); return; }
    const mod = u.protocol === 'http:' ? http : https;
    const payload = body == null ? null : (typeof body === 'string' ? body : JSON.stringify(body));
    const h = { ...headers };
    if (payload) {
      h['Content-Type'] = 'application/json';
      h['Content-Length'] = Buffer.byteLength(payload);
    }
    const req = mod.request({
      hostname: u.hostname,
      port: u.port || (u.protocol === 'http:' ? 80 : 443),
      path: u.pathname + u.search,
      method,
      headers: h,
      timeout,
    }, (res) => {
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { buf += d; });
      res.on('end', () => resolve({ status: res.statusCode, body: buf, headers: res.headers }));
    });
    req.on('error', (e) => resolve({ status: 0, body: 'ERR ' + e.message, headers: {} }));
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, body: 'TIMEOUT', headers: {} }); });
    if (payload) req.write(payload);
    req.end();
  });
}

// ---------------- 建表（首次自动） ----------------
let schemaReady = false;
async function ensureSchema() {
  if (schemaReady) return;
  try {
    await run(`CREATE TABLE IF NOT EXISTS social.oj_problems (
      id serial PRIMARY KEY,
      slug text UNIQUE NOT NULL,
      title text NOT NULL,
      difficulty text NOT NULL DEFAULT 'easy',
      statement text NOT NULL DEFAULT '',
      input_format text NOT NULL DEFAULT '',
      output_format text NOT NULL DEFAULT '',
      samples jsonb NOT NULL DEFAULT '[]'::jsonb,
      hint text NOT NULL DEFAULT '',
      tags jsonb NOT NULL DEFAULT '[]'::jsonb,
      tests jsonb NOT NULL DEFAULT '[]'::jsonb,
      time_limit integer NOT NULL DEFAULT 2000,
      memory_limit integer NOT NULL DEFAULT 131072,
      visible boolean NOT NULL DEFAULT true,
      created_by text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await run(`CREATE TABLE IF NOT EXISTS social.oj_submissions (
      id serial PRIMARY KEY,
      username text NOT NULL,
      problem_slug text NOT NULL,
      language text NOT NULL,
      source text NOT NULL,
      verdict text NOT NULL DEFAULT 'PENDING',
      time_ms integer NOT NULL DEFAULT 0,
      memory_kb integer NOT NULL DEFAULT 0,
      detail jsonb NOT NULL DEFAULT '{}'::jsonb,
      contest_slug text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await run('CREATE INDEX IF NOT EXISTS oj_sub_user_idx ON social.oj_submissions (username)');
    await run('CREATE INDEX IF NOT EXISTS oj_sub_prob_idx ON social.oj_submissions (problem_slug)');
    await run(`CREATE TABLE IF NOT EXISTS social.oj_solutions (
      id serial PRIMARY KEY,
      problem_slug text NOT NULL,
      username text NOT NULL,
      content text NOT NULL,
      likes jsonb NOT NULL DEFAULT '[]'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await run(`CREATE TABLE IF NOT EXISTS social.oj_comments (
      id serial PRIMARY KEY,
      problem_slug text NOT NULL,
      username text NOT NULL,
      content text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await run(`CREATE TABLE IF NOT EXISTS social.oj_contests (
      id serial PRIMARY KEY,
      slug text UNIQUE NOT NULL,
      title text NOT NULL,
      starts_at timestamptz NOT NULL,
      ends_at timestamptz NOT NULL,
      problems jsonb NOT NULL DEFAULT '[]'::jsonb,
      created_by text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
    schemaReady = true;
  } catch (e) {
    // 表已存在或权限不足时，下次重试
    schemaReady = true;
  }
}

// ---------------- 题目 ----------------
const problems = {
  /** 列表（不含测试数据与隐藏用例） */
  async list(includeHidden) {
    await ensureSchema();
    const res = await run(
      `SELECT slug, title, difficulty, tags, visible, created_at,
              coalesce(length(tests::text), 0) AS test_len
         FROM social.oj_problems
        ${includeHidden ? '' : 'WHERE visible = true'}
        ORDER BY
          CASE difficulty WHEN 'easy' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
          id`,
    );
    return parseRows(res).map((r) => ({
      slug: r.slug,
      title: r.title,
      difficulty: r.difficulty,
      tags: parseMaybeJson(r.tags) || [],
      visible: r.visible,
      testCount: countTests(r.test_len),
    }));
  },

  /** 单题详情（管理端可看测试数据） */
  async get(slug, isAdmin) {
    await ensureSchema();
    const res = await run(
      `SELECT * FROM social.oj_problems WHERE slug = ${lit(checkSlug(slug))} LIMIT 1`,
    );
    const r = parseRows(res)[0];
    if (!r) throw new Error('题目不存在');
    if (!r.visible && !isAdmin) throw new Error('题目不存在');
    return {
      slug: r.slug,
      title: r.title,
      difficulty: r.difficulty,
      statement: r.statement,
      inputFormat: r.input_format,
      outputFormat: r.output_format,
      samples: parseMaybeJson(r.samples) || [],
      hint: r.hint,
      tags: parseMaybeJson(r.tags) || [],
      timeLimit: Number(r.time_limit),
      memoryLimit: Number(r.memory_limit),
      visible: r.visible,
      createdBy: r.created_by,
      // 只有管理员拿到真实测试数据
      tests: isAdmin ? (parseMaybeJson(r.tests) || []) : undefined,
      testCount: (parseMaybeJson(r.tests) || []).length,
    };
  },

  /** 创建 / 更新（管理员） */
  async save(p, username) {
    await ensureSchema();
    checkSlug(p.slug);
    if (!p.title) throw new Error('标题不能为空');
    const tests = Array.isArray(p.tests) ? p.tests : [];
    const samples = Array.isArray(p.samples) ? p.samples : [];
    const tags = Array.isArray(p.tags) ? p.tags : [];
    const exists = await run(
      `SELECT id FROM social.oj_problems WHERE slug = ${lit(p.slug)} LIMIT 1`,
    );
    if (parseRows(exists).length) {
      await run(`UPDATE social.oj_problems SET
        title = ${lit(p.title)},
        difficulty = ${lit(p.difficulty || 'easy')},
        statement = ${lit(p.statement || '')},
        input_format = ${lit(p.inputFormat || '')},
        output_format = ${lit(p.outputFormat || '')},
        samples = ${litJson(samples)},
        hint = ${lit(p.hint || '')},
        tags = ${litJson(tags)},
        tests = ${litJson(tests)},
        time_limit = ${Number(p.timeLimit) || 2000},
        memory_limit = ${Number(p.memoryLimit) || 131072},
        visible = ${p.visible === false ? 'false' : 'true'}
        WHERE slug = ${lit(p.slug)}`);
      return { created: false };
    }
    await run(`INSERT INTO social.oj_problems
      (slug, title, difficulty, statement, input_format, output_format,
       samples, hint, tags, tests, time_limit, memory_limit, visible, created_by)
      VALUES (
        ${lit(p.slug)}, ${lit(p.title)}, ${lit(p.difficulty || 'easy')},
        ${lit(p.statement || '')}, ${lit(p.inputFormat || '')}, ${lit(p.outputFormat || '')},
        ${litJson(samples)}, ${lit(p.hint || '')}, ${litJson(tags)}, ${litJson(tests)},
        ${Number(p.timeLimit) || 2000}, ${Number(p.memoryLimit) || 131072},
        ${p.visible === false ? 'false' : 'true'}, ${lit(username || '')}
      )`);
    return { created: true };
  },

  async remove(slug) {
    await ensureSchema();
    await run(`DELETE FROM social.oj_problems WHERE slug = ${lit(checkSlug(slug))}`);
    return true;
  },
};

function parseMaybeJson(v) {
  if (v == null) return null;
  if (typeof v === 'object') return v;
  try { return JSON.parse(v); } catch { return null; }
}
function countTests(len) {
  const n = Number(len);
  // 粗估：每条约 40 字符
  return n > 0 ? Math.max(1, Math.round(n / 60)) : 0;
}

// ---------------- 判题 ----------------
/**
 * 用 Judge0 跑一份代码。
 * @returns { verdict, timeMs, memoryKb, detail }
 */
async function judgeOnce({ source, langId, stdin, expected, timeLimitMs, memoryKb }) {
  const base = judge0Base();
  const hdr = judge0Token() ? { 'X-Auth-Token': judge0Token() } : {};

  const createRes = await httpRequest(`${base}/submissions/?base64_encoded=false`, {
    method: 'POST',
    headers: hdr,
    body: {
      source_code: source,
      language_id: langId,
      stdin: stdin || '',
      expected_output: expected == null ? undefined : expected,
      cpu_time_limit: Math.max(0.5, (timeLimitMs || 2000) / 1000),
      wall_time_limit: Math.max(2, ((timeLimitMs || 2000) / 1000) * 3),
      memory_limit: memoryKb || 131072,
    },
  });
  if (createRes.status !== 201 && createRes.status !== 200) {
    return {
      verdict: 'JUDGE_ERROR',
      timeMs: 0, memoryKb: 0,
      detail: { message: `判题服务返回 ${createRes.status}：${String(createRes.body).slice(0, 200)}` },
    };
  }
  let token = null;
  try { token = JSON.parse(createRes.body).token; } catch { /* ignore */ }
  if (!token) {
    return { verdict: 'JUDGE_ERROR', timeMs: 0, memoryKb: 0, detail: { message: '没有拿到判题令牌' } };
  }

  // 轮询
  for (let i = 0; i < 90; i++) {
    await new Promise((r) => setTimeout(r, 700));
    const got = await httpRequest(`${base}/submissions/${token}?base64_encoded=false`, { headers: hdr });
    if (got.status !== 200) continue;
    let j;
    try { j = JSON.parse(got.body); } catch { continue; }
    const st = j.status && j.status.id;
    if (st === 1 || st === 2) continue; // In Queue / Processing
    return {
      verdict: judge0Verdict(st),
      timeMs: Math.round(Number(j.time || 0) * 1000),
      memoryKb: Math.round(Number(j.memory || 0)),
      detail: {
        stdout: clamp(j.stdout, 4000),
        stderr: clamp(j.stderr, 4000),
        compileOutput: clamp(j.compile_output, 8000),
        message: j.message || '',
        exitCode: j.exit_code,
        judgeStatus: j.status && j.status.description,
      },
    };
  }
  return { verdict: 'JUDGE_TIMEOUT', timeMs: 0, memoryKb: 0, detail: { message: '判题超时（超过 60 秒），可能判题服务繁忙，请稍后重试' } };
}

function clamp(s, n) {
  if (!s) return '';
  const t = String(s);
  return t.length > n ? t.slice(0, n) + '\n…（输出过长已截断）' : t;
}

function judge0Verdict(statusId) {
  switch (statusId) {
    case 3: return 'AC';
    case 4: return 'WA';
    case 5: return 'TLE';
    case 6: return 'CE';
    case 7: case 8: case 9: case 10: case 11: case 12: return 'RE';
    case 13: return 'INTERNAL';
    case 14: return 'OLE';
    default: return 'UNKNOWN';
  }
}

// ---------------- 提交 ----------------
const submissions = {
  /** 提交并判题 */
  async submit({ username, slug, language, source, contestSlug }) {
    await ensureSchema();
    const lang = LANG_BY_KEY.get(language);
    if (!lang) throw new Error('不支持的语言');
    if (!source || source.length > 20000) throw new Error('代码为空或过长（上限 20000 字符）');

    const prob = await problems.get(slug, false);
    // 注意：problems.get 在非管理员时出于安全不返回 tests，
    // 但判题端必须拿到真实测试数据，所以这里单独查一次。
    const tRes = await run(
      `SELECT tests, time_limit, memory_limit FROM social.oj_problems WHERE slug = ${lit(checkSlug(slug))} LIMIT 1`,
    );
    const tRow = parseRows(tRes)[0];
    const tests = tRow ? (parseMaybeJson(tRow.tests) || []) : [];
    if (!tests.length) throw new Error('这道题还没有测试数据，暂时不能判题');

    const timeLimit = Number(tRow.time_limit) || prob.timeLimit || 2000;
    const memLimit = Number(tRow.memory_limit) || prob.memoryLimit || 131072;

    // 总预算 240 秒，避免单次提交把云函数跑满
    const deadline = Date.now() + 240000;

    let finalVerdict = 'AC';
    let maxTime = 0;
    let maxMem = 0;
    let firstFail = null;

    for (let i = 0; i < tests.length; i++) {
      if (Date.now() > deadline) {
        finalVerdict = 'JUDGE_TIMEOUT';
        firstFail = { index: i + 1, total: tests.length, input: '', expected: '', verdict: 'JUDGE_TIMEOUT', message: '整体评测超时，请减少测试点或稍后重试' };
        break;
      }
      const t = tests[i];
      const r = await judgeOnce({
        source,
        langId: lang.id,
        stdin: t.input,
        expected: t.output,
        timeLimitMs: timeLimit,
        memoryKb: memLimit,
      });
      if (r.timeMs > maxTime) maxTime = r.timeMs;
      if (r.memoryKb > maxMem) maxMem = r.memoryKb;
      if (r.verdict !== 'AC') {
        finalVerdict = r.verdict;
        firstFail = {
          index: i + 1,
          total: tests.length,
          input: clamp(t.input, 800),
          expected: clamp(t.output, 800),
          ...r.detail,
          verdict: r.verdict,
        };
        break;
      }
    }

    const detail = firstFail ? { fail: firstFail } : {
      passed: tests.length,
      total: tests.length,
      message: `全部 ${tests.length} 个测试点通过`,
    };

    const ins = await run(`WITH ins AS (
      INSERT INTO social.oj_submissions
        (username, problem_slug, language, source, verdict, time_ms, memory_kb, detail, contest_slug)
      VALUES (
        ${lit(username)}, ${lit(slug)}, ${lit(language)}, ${lit(source)},
        ${lit(finalVerdict)}, ${maxTime}, ${maxMem}, ${litJson(detail)}, ${lit(contestSlug || '')}
      )
      RETURNING id, username, problem_slug, language, verdict, time_ms, memory_kb, detail, created_at, contest_slug
    ) SELECT * FROM ins`);
    const r = parseRows(ins)[0] || {};
    return toSubmission(r, true);
  },

  /** 我的提交 */
  async mine(username, limit = 30) {
    await ensureSchema();
    const res = await run(
      `SELECT id, username, problem_slug, language, verdict, time_ms, memory_kb, detail, created_at
         FROM social.oj_submissions WHERE username = ${lit(username)}
        ORDER BY id DESC LIMIT ${Math.min(200, Math.max(1, Number(limit) || 30))}`,
    );
    return parseRows(res).map((r) => toSubmission(r, false));
  },

  /** 某题的全部提交（管理员） */
  async byProblem(slug, limit = 50) {
    await ensureSchema();
    const res = await run(
      `SELECT id, username, problem_slug, language, verdict, time_ms, memory_kb, detail, created_at
         FROM social.oj_submissions WHERE problem_slug = ${lit(checkSlug(slug))}
        ORDER BY id DESC LIMIT ${Math.min(200, Math.max(1, Number(limit) || 50))}`,
    );
    return parseRows(res).map((r) => toSubmission(r, false));
  },

  /** 单条详情（含源码） */
  async get(id, me, isAdmin) {
    await ensureSchema();
    const res = await run(
      `SELECT * FROM social.oj_submissions WHERE id = ${Number(id) || 0} LIMIT 1`,
    );
    const r = parseRows(res)[0];
    if (!r) throw new Error('提交不存在');
    if (r.username !== me && !isAdmin) throw new Error('无权查看');
    return toSubmission(r, true);
  },
};

function toSubmission(r, withSource) {
  const out = {
    id: Number(r.id),
    username: r.username,
    slug: r.problem_slug,
    language: r.language,
    verdict: r.verdict,
    timeMs: Number(r.time_ms || 0),
    memoryKb: Number(r.memory_kb || 0),
    detail: parseMaybeJson(r.detail) || {},
    createdAt: r.created_at ? new Date(r.created_at).getTime() : 0,
    contestSlug: r.contest_slug || '',
  };
  if (withSource) out.source = r.source;
  return out;
}

// ---------------- 排行榜 ----------------
const ranking = {
  async board(limit = 100) {
    await ensureSchema();
    const res = await run(`SELECT username, problem_slug FROM social.oj_submissions WHERE verdict = 'AC'`);
    const rows = parseRows(res);
    const byUser = new Map();
    for (const r of rows) {
      if (!byUser.has(r.username)) byUser.set(r.username, new Set());
      byUser.get(r.username).add(r.problem_slug);
    }
    // 每题通过人数
    const perProblem = new Map();
    for (const r of rows) perProblem.set(r.problem_slug, (perProblem.get(r.problem_slug) || 0) + 1);
    const list = [...byUser.entries()]
      .map(([username, set]) => ({ username, solved: set.size }))
      .sort((a, b) => b.solved - a.solved || a.username.localeCompare(b.username))
      .slice(0, Math.min(300, Math.max(1, Number(limit) || 100)));
    return {
      list,
      perProblem: Object.fromEntries(perProblem),
    };
  },
};

// ---------------- 题解 / 讨论 ----------------
const community = {
  async listSolutions(slug) {
    await ensureSchema();
    const res = await run(
      `SELECT id, problem_slug, username, content, likes, created_at
         FROM social.oj_solutions WHERE problem_slug = ${lit(checkSlug(slug))}
        ORDER BY id DESC LIMIT 100`,
    );
    return parseRows(res).map((r) => ({
      id: Number(r.id),
      username: r.username,
      content: r.content,
      likes: parseMaybeJson(r.likes) || [],
      createdAt: r.created_at ? new Date(r.created_at).getTime() : 0,
    }));
  },

  async addSolution(slug, username, content) {
    await ensureSchema();
    const c = String(content || '').trim();
    if (!c) throw new Error('内容不能为空');
    if (c.length > 8000) throw new Error('题解太长（上限 8000 字）');
    await run(`INSERT INTO social.oj_solutions (problem_slug, username, content)
      VALUES (${lit(checkSlug(slug))}, ${lit(username)}, ${lit(c)})`);
    return true;
  },

  async likeSolution(id, username) {
    await ensureSchema();
    const res = await run(`SELECT likes FROM social.oj_solutions WHERE id = ${Number(id) || 0} LIMIT 1`);
    const r = parseRows(res)[0];
    if (!r) throw new Error('题解不存在');
    const likes = new Set(parseMaybeJson(r.likes) || []);
    if (likes.has(username)) likes.delete(username); else likes.add(username);
    await run(`UPDATE social.oj_solutions SET likes = ${litJson([...likes])} WHERE id = ${Number(id)}`);
    return [...likes];
  },

  async listComments(slug) {
    await ensureSchema();
    const res = await run(
      `SELECT id, username, content, created_at FROM social.oj_comments
        WHERE problem_slug = ${lit(checkSlug(slug))} ORDER BY id DESC LIMIT 200`,
    );
    return parseRows(res).map((r) => ({
      id: Number(r.id),
      username: r.username,
      content: r.content,
      createdAt: r.created_at ? new Date(r.created_at).getTime() : 0,
    }));
  },

  async addComment(slug, username, content) {
    await ensureSchema();
    const c = String(content || '').trim();
    if (!c) throw new Error('内容不能为空');
    if (c.length > 2000) throw new Error('评论太长（上限 2000 字）');
    await run(`INSERT INTO social.oj_comments (problem_slug, username, content)
      VALUES (${lit(checkSlug(slug))}, ${lit(username)}, ${lit(c)})`);
    return true;
  },
};

// ---------------- 比赛 ----------------
const contests = {
  async list() {
    await ensureSchema();
    const res = await run(
      `SELECT slug, title, starts_at, ends_at, problems FROM social.oj_contests ORDER BY id DESC LIMIT 50`,
    );
    const now = Date.now();
    return parseRows(res).map((r) => {
      const s = new Date(r.starts_at).getTime();
      const e = new Date(r.ends_at).getTime();
      return {
        slug: r.slug,
        title: r.title,
        startsAt: s,
        endsAt: e,
        problems: parseMaybeJson(r.problems) || [],
        status: now < s ? 'upcoming' : now > e ? 'ended' : 'running',
      };
    });
  },

  async create({ slug, title, startsAt, endsAt, problems: list }, username) {
    await ensureSchema();
    checkSlug(slug);
    if (!title) throw new Error('比赛名不能为空');
    if (!(startsAt < endsAt)) throw new Error('结束时间必须晚于开始时间');
    await run(`INSERT INTO social.oj_contests (slug, title, starts_at, ends_at, problems, created_by)
      VALUES (${lit(slug)}, ${lit(title)},
        ${lit(new Date(startsAt).toISOString())}, ${lit(new Date(endsAt).toISOString())},
        ${litJson(list || [])}, ${lit(username)})`);
    return true;
  },

  async board(slug) {
    await ensureSchema();
    const res = await run(
      `SELECT username, problem_slug, verdict FROM social.oj_submissions
        WHERE contest_slug = ${lit(checkSlug(slug))} AND verdict = 'AC'`,
    );
    const rows = parseRows(res);
    const byUser = new Map();
    for (const r of rows) {
      if (!byUser.has(r.username)) byUser.set(r.username, new Set());
      byUser.get(r.username).add(r.problem_slug);
    }
    return [...byUser.entries()]
      .map(([username, set]) => ({ username, solved: set.size }))
      .sort((a, b) => b.solved - a.solved || a.username.localeCompare(b.username));
  },
};

// ---------------- 对外 ----------------
const oj = {
  problems,
  submissions,
  ranking,
  community,
  contests,
  LANGUAGES,
  /** 健康检查：暴露当前判题后端 */
  async ping() {
    const base = judge0Base();
    const r = await httpRequest(`${base}/about`, { timeout: 12000 });
    let info = null;
    try { info = JSON.parse(r.body); } catch { /* ignore */ }
    return {
      judge0Url: base,
      hasToken: !!judge0Token(),
      reachable: r.status === 200,
      httpStatus: r.status,
      rawBody: String(r.body || '').slice(0, 200),
      version: info && info.version,
      languages: LANGUAGES,
    };
  },
};

module.exports = { oj };
