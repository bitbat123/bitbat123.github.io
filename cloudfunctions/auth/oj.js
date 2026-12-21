// OJ 后端：题目 / 提交 / 判题 / 排行榜 / 题解 / 比赛
// 判题后端：paiza.io（免费免注册）
const https = require('https');
const http = require('http');
const { URL } = require('url');
const { run, parseRows } = require('./social.js');

// ---------------- 配置 ----------------
// 语言白名单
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
      difficulty text NOT NULL DEFAULT 'intro',
      statement text NOT NULL DEFAULT '',
      input_format text NOT NULL DEFAULT '',
      output_format text NOT NULL DEFAULT '',
      samples jsonb NOT NULL DEFAULT '[]'::jsonb,
      hint text NOT NULL DEFAULT '',
      tags jsonb NOT NULL DEFAULT '[]'::jsonb,
      tests jsonb NOT NULL DEFAULT '[]'::jsonb,
      time_limit integer NOT NULL DEFAULT 1000,
      memory_limit integer NOT NULL DEFAULT 131072,
      visible boolean NOT NULL DEFAULT true,
      created_by text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
    // 题号系统：# 系列（管理组）与 C 系列（普通用户），各自独立递增
    await run(`ALTER TABLE social.oj_problems ADD COLUMN IF NOT EXISTS code text`);
    await run(`ALTER TABLE social.oj_problems ADD COLUMN IF NOT EXISTS series text NOT NULL DEFAULT 'hash'`);
    await run(`ALTER TABLE social.oj_problems ADD COLUMN IF NOT EXISTS seq integer NOT NULL DEFAULT 0`);
    // Special Judge：checker 源码 + 语言（为空表示普通逐字节比对）
    await run(`ALTER TABLE social.oj_problems ADD COLUMN IF NOT EXISTS spj_source text`);
    await run(`ALTER TABLE social.oj_problems ADD COLUMN IF NOT EXISTS spj_language text`);
    // 题目类型：normal = 普通题（进题单）；contest = 比赛赛题（只进赛题池，不进题单）
    await run(`ALTER TABLE social.oj_problems ADD COLUMN IF NOT EXISTS problem_type text NOT NULL DEFAULT 'normal'`);
    await run(`CREATE INDEX IF NOT EXISTS oj_problems_type_idx ON social.oj_problems (problem_type)`);
    await run(`CREATE UNIQUE INDEX IF NOT EXISTS oj_problems_code_idx ON social.oj_problems (code)`);
    await run(`CREATE INDEX IF NOT EXISTS oj_problems_series_seq_idx ON social.oj_problems (series, seq)`);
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
// ---------------- 难度体系 ----------------
// 12 档，由 0~1000 的难度分唯一决定。
// difficulty = 分数（真实数据），标签由分数区间推导，不再单独存储。
const DIFF_BANDS = [
  { min: 0, max: 100, label: '入门', key: 'intro', color: '#22c55e' },
  { min: 101, max: 200, label: '普及-', key: 'pminus', color: '#4ade80' },
  { min: 201, max: 300, label: '普及', key: 'popular', color: '#22d3ee' },
  { min: 301, max: 400, label: '普及+', key: 'popularplus', color: '#38bdf8' },
  { min: 401, max: 500, label: '提高-', key: 'improveminus', color: '#60a5fa' },
  { min: 501, max: 600, label: '提高', key: 'improve', color: '#fbbf24' },
  { min: 601, max: 700, label: '提高+', key: 'improveplus', color: '#f59e0b' },
  { min: 701, max: 800, label: '省选-', key: 'provinceminus', color: '#fb923c' },
  { min: 801, max: 850, label: '省选', key: 'province', color: '#f97316' },
  { min: 851, max: 900, label: '省选+', key: 'provinceplus', color: '#ef4444' },
  { min: 901, max: 950, label: 'NOI', key: 'noi', color: '#dc2626' },
  { min: 951, max: 1000, label: 'NOI+', key: 'noiplus', color: '#a855f7' },
];
const DEFAULT_TIME_LIMIT = 1000;

/** 分数 → 档位 */
function diffBandOf(score) {
  const s = Math.max(0, Math.min(1000, Number(score) || 0));
  for (const b of DIFF_BANDS) {
    if (s >= b.min && s <= b.max) return b;
  }
  return DIFF_BANDS[0];
}

/** 把任意输入归一化成 0~1000 的分数（兼容旧的字符串难度） */
const LEGACY_SCORE = {
  intro: 60, pminus: 150, popular: 250, popularplus: 350,
  improveminus: 450, improve: 550, improveplus: 650,
  provinceminus: 750, province: 830, provinceplus: 880,
  noi: 930, noiplus: 980,
  // 更早的 7 级
  easy: 60, medium: 250, hard: 550,
};
function normScore(v) {
  if (typeof v === 'number' && Number.isFinite(v)) {
    return Math.max(0, Math.min(1000, Math.round(v)));
  }
  const s = String(v == null ? '' : v).trim();
  if (!s) return 60;
  const n = Number(s);
  if (Number.isFinite(n) && s.match(/^-?\d+$/)) {
    return Math.max(0, Math.min(1000, Math.round(n)));
  }
  if (LEGACY_SCORE[s] != null) return LEGACY_SCORE[s];
  return 60;
}

/** 题号：#0001 / C0001，四位补零 */
function formatCode(series, seq) {
  const prefix = series === 'c' ? 'C' : '#';
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

/** 分配下一个题号（同系列 max+1） */
async function nextSeq(series) {
  const res = await run(
    `SELECT COALESCE(MAX(seq), 0) AS m FROM social.oj_problems WHERE series = ${lit(series)}`,
  );
  const row = parseRows(res)[0];
  return Number(row && row.m ? row.m : 0) + 1;
}

const problems = {
  /** 列表（不含测试数据与隐藏用例） */
  async list(includeHidden) {
    await ensureSchema();
    const res = await run(
      `SELECT slug, title, difficulty, tags, visible, created_at,
              COALESCE(code, '') AS code, COALESCE(series, 'hash') AS series,
              COALESCE(seq, 0) AS seq, created_by,
              COALESCE(jsonb_array_length(tests), 0) AS test_count
         FROM social.oj_problems
        ${includeHidden ? "WHERE COALESCE(problem_type, 'normal') = 'normal'" : "WHERE visible = true AND COALESCE(problem_type, 'normal') = 'normal'"}
        ORDER BY series, seq, id`,
    );
    return parseRows(res).map((r) => {
      const score = normScore(r.difficulty);
      const band = diffBandOf(score);
      return {
        slug: r.slug,
        title: r.title,
        difficulty: score,
        difficultyScore: score,
        difficultyLabel: band.label,
        difficultyKey: band.key,
        tags: parseMaybeJson(r.tags) || [],
        visible: r.visible,
        testCount: Number(r.test_count || 0),
        code: r.code || '',
        series: r.series || 'hash',
        seq: Number(r.seq || 0),
        createdBy: r.created_by || '',
        problemType: r.problem_type || 'normal',
      };
    });
  },

  /** 比赛赛题池（仅超级管理员可见） */
  async contestPool() {
    await ensureSchema();
    const res = await run(
      `SELECT slug, title, difficulty, tags, created_by, created_at,
              COALESCE(code, '') AS code,
              COALESCE(jsonb_array_length(tests), 0) AS test_count
         FROM social.oj_problems
        WHERE COALESCE(problem_type, 'normal') = 'contest'
        ORDER BY id DESC`,
    );
    return parseRows(res).map((r) => {
      const score = normScore(r.difficulty);
      const band = diffBandOf(score);
      return {
        slug: r.slug,
        title: r.title,
        difficulty: score,
        difficultyLabel: band.label,
        difficultyKey: band.key,
        tags: parseMaybeJson(r.tags) || [],
        testCount: Number(r.test_count || 0),
        code: r.code || '',
        createdBy: r.created_by || '',
        createdAt: r.created_at,
      };
    });
  },
  /** 单题详情（canEdit 时可看测试数据） */
  async get(slug, canEdit) {
    await ensureSchema();
    const res = await run(
      `SELECT * FROM social.oj_problems WHERE slug = ${lit(checkSlug(slug))} LIMIT 1`,
    );
    const r = parseRows(res)[0];
    if (!r) throw new Error('题目不存在');
    if (!r.visible && !canEdit) throw new Error('题目不存在');
    const tests = parseMaybeJson(r.tests) || [];
    const score = normScore(r.difficulty);
    const band = diffBandOf(score);
    return {
      slug: r.slug,
      title: r.title,
      difficulty: score,
      difficultyScore: score,
      difficultyLabel: band.label,
      difficultyKey: band.key,
      statement: r.statement,
      inputFormat: r.input_format,
      outputFormat: r.output_format,
      samples: parseMaybeJson(r.samples) || [],
      hint: r.hint,
      tags: parseMaybeJson(r.tags) || [],
      timeLimit: Number(r.time_limit) || DEFAULT_TIME_LIMIT,
      memoryLimit: Number(r.memory_limit) || 131072,
      visible: r.visible,
      createdBy: r.created_by,
      problemType: r.problem_type || 'normal',
      code: r.code || '',
      series: r.series || 'hash',
      seq: Number(r.seq || 0),
      tests: canEdit ? tests : undefined,
      testCount: tests.length,
    };
  },

  /**
   * 创建 / 更新。
   * 新题题号由服务端按 series 顺序分配，用户不能自定。
   */
  async save(p, username, perm) {
    await ensureSchema();
    if (!p.title) throw new Error('标题不能为空');

    const tests = Array.isArray(p.tests) ? p.tests : [];
    const samples = Array.isArray(p.samples) ? p.samples : [];
    const tags = Array.isArray(p.tags) ? p.tags : [];
    const difficulty = normScore(p.difficulty);
    // 比赛赛题强制不进题单
    const problemType = p.problemType === 'contest' ? 'contest' : 'normal';
    const forceHidden = problemType === 'contest';
    const timeLimit = Number(p.timeLimit) || DEFAULT_TIME_LIMIT;
    const memoryLimit = Number(p.memoryLimit) || 131072;

    // ---- 更新已有题目 ----
    if (p.slug) {
      checkSlug(p.slug);
      const cur = await run(
        `SELECT id, COALESCE(series,'hash') AS series, COALESCE(seq,0) AS seq, created_by
           FROM social.oj_problems WHERE slug = ${lit(p.slug)} LIMIT 1`,
      );
      const row = parseRows(cur)[0];
      if (!row) throw new Error('题目不存在');
      if (row.series === 'hash' && !perm.canHash) throw new Error('只有管理员能编辑 # 系列题目');
      if (row.series === 'c' && row.created_by !== username && !perm.canHash) {
        throw new Error('只能编辑自己创建的题目');
      }
      await run(`UPDATE social.oj_problems SET
        title = ${lit(p.title)},
        difficulty = ${lit(difficulty)},
        statement = ${lit(p.statement || '')},
        input_format = ${lit(p.inputFormat || '')},
        output_format = ${lit(p.outputFormat || '')},
        samples = ${litJson(samples)},
        hint = ${lit(p.hint || '')},
        tags = ${litJson(tags)},
        tests = ${litJson(tests)},
        time_limit = ${timeLimit},
        memory_limit = ${memoryLimit},
        spj_source = ${p.spjSource ? lit(String(p.spjSource)) : 'NULL'},
        spj_language = ${p.spjSource ? lit(String(p.spjLanguage || 'cpp')) : 'NULL'},
        problem_type = ${lit(problemType)},
        visible = ${(forceHidden || p.visible === false) ? 'false' : 'true'}
        WHERE slug = ${lit(p.slug)}`);
      return {
        created: false,
        slug: p.slug,
        code: formatCode(row.series, Number(row.seq)),
      };
    }

    // ---- 新建题目 ----
    const series = perm.canHash ? 'hash' : 'c';
    if (series === 'c' && !perm.canCreateC) throw new Error('你当前等级不能创建题目');

    const seq = await nextSeq(series);
    const slug = `${series === 'c' ? 'c' : 'p'}-${String(seq).padStart(4, '0')}`;
    const code = formatCode(series, seq);

    await run(`INSERT INTO social.oj_problems
      (slug, title, difficulty, statement, input_format, output_format,
       samples, hint, tags, tests, time_limit, memory_limit, visible, created_by,
       code, series, seq, spj_source, spj_language, problem_type)
      VALUES (
        ${lit(slug)}, ${lit(p.title)}, ${lit(difficulty)},
        ${lit(p.statement || '')}, ${lit(p.inputFormat || '')}, ${lit(p.outputFormat || '')},
        ${litJson(samples)}, ${lit(p.hint || '')}, ${litJson(tags)}, ${litJson(tests)},
        ${timeLimit}, ${memoryLimit},
        ${(forceHidden || p.visible === false) ? 'false' : 'true'}, ${lit(username || '')},
        ${lit(code)}, ${lit(series)}, ${seq},
        ${p.spjSource ? lit(String(p.spjSource)) : 'NULL'},
        ${p.spjSource ? lit(String(p.spjLanguage || 'cpp')) : 'NULL'},
        ${lit(problemType)}
      )`);
    return { created: true, slug, code, seq, series };
  },

  /** 删除（仅超管） */
  async remove(slug, perm) {
    await ensureSchema();
    if (!perm.canDelete) throw new Error('只有超级管理员能删除题目');
    await run(`DELETE FROM social.oj_problems WHERE slug = ${lit(checkSlug(slug))}`);
    return true;
  },
};

function parseMaybeJson(v) {
  if (v == null) return null;
  if (typeof v === 'object') return v;
  try { return JSON.parse(v); } catch { return null; }
}


// ---------------- 判题 ----------------
/**
/** 带重试的 HTTP 请求（网络抖动时自动重试） */
// ---------------- 判题后端 ----------------
// 主后端：paiza.io（免费、免注册、无需 API key，国内可访问）
// 备用后端：如以后自建 Judge0，可在此扩展

const PAIZA_HOST = 'api.paiza.io';
const PAIZA_KEY = process.env.PAIZA_KEY || 'guest';

/** 我们的语言 key → paiza language */
const PAIZA_LANG = {
  cpp: 'cpp',
  c: 'c',
  python: 'python3',
  java: 'java',
};

function paizaLang(langKey) {
  return PAIZA_LANG[langKey] || 'cpp';
}

/** 表单 POST */
function formPost(host, path, form, timeout = 40000) {
  return new Promise((resolve) => {
    const data = Object.keys(form)
      .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(form[k] == null ? '' : String(form[k]))}`)
      .join('&');
    const req = https.request({
      hostname: host,
      path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(data),
      },
      timeout,
    }, (res) => {
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { buf += d; });
      res.on('end', () => resolve({ status: res.statusCode, body: buf }));
    });
    req.on('error', (e) => resolve({ status: 0, body: 'ERR ' + e.message }));
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, body: 'TIMEOUT' }); });
    req.write(data);
    req.end();
  });
}

/** paiza：跑一份代码，返回 stdout / stderr / 编译信息 / 耗时 */
async function paizaRun({ source, lang, stdin }) {
  const create = await formPost(PAIZA_HOST, '/runners/create', {
    source_code: source,
    language: lang,
    input: stdin || '',
    api_key: PAIZA_KEY,
    longpoll: 'true',
    longpoll_timeout: '30',
  });
  if (create.status !== 200) {
    return { ok: false, message: `判题服务返回 ${create.status}` };
  }
  let id = null;
  try { id = JSON.parse(create.body).id; } catch { /* ignore */ }
  if (!id) {
    return { ok: false, message: '没有拿到判题任务 ID：' + String(create.body).slice(0, 120) };
  }

  // 轮询（最多 60 秒）
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 600));
    const st = await httpRequest(
      `https://${PAIZA_HOST}/runners/get_status?id=${encodeURIComponent(id)}&api_key=${encodeURIComponent(PAIZA_KEY)}`,
      { timeout: 20000 },
    );
    if (st.status !== 200) continue;
    let status = null;
    try { status = JSON.parse(st.body).status; } catch { continue; }
    if (status === 'completed') {
      const d = await httpRequest(
        `https://${PAIZA_HOST}/runners/get_details?id=${encodeURIComponent(id)}&api_key=${encodeURIComponent(PAIZA_KEY)}`,
        { timeout: 25000 },
      );
      if (d.status !== 200) continue;
      let j = null;
      try { j = JSON.parse(d.body); } catch { continue; }
      return {
        ok: true,
        buildResult: j.build_result || '',
        buildStderr: j.build_stderr || '',
        buildStdout: j.build_stdout || '',
        stdout: j.stdout || '',
        stderr: j.stderr || '',
        exitCode: Number(j.exit_code || 0),
        timeSec: Number(j.time || 0),
        memoryKb: Math.round(Number(j.memory || 0) / 1024),
        result: j.result || '',
      };
    }
  }
  return { ok: false, message: '判题超时（60 秒内没有结果）' };
}

/** 比较输出：忽略行尾空白和末尾空行 */
function normalizeOutput(s) {
  if (s == null) return '';
  return String(s)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n+$/g, '');
}

/** 根据 paiza 返回判定结论 */
function verdictOf(out, expected, timeLimitMs) {
  if (!out.ok) return { verdict: 'JUDGE_ERROR', message: out.message || '判题失败' };

  // 编译失败
  if (out.buildResult && out.buildResult !== 'success') {
    return {
      verdict: 'CE',
      message: '编译错误',
      compileOutput: clamp(out.buildStderr || out.buildStdout || '', 8000),
    };
  }

  // 运行失败
  if (out.result === 'failure' || out.exitCode !== 0) {
    // 区分超时和运行时错误
    const errText = (out.stderr || '') + (out.buildStderr || '');
    if (/timeout|Time Limit|killed/i.test(errText)) {
      return { verdict: 'TLE', message: '运行超时', stderr: clamp(out.stderr, 4000) };
    }
    return {
      verdict: 'RE',
      message: '运行时错误（退出码 ' + out.exitCode + '）',
      stderr: clamp(out.stderr, 4000),
    };
  }

  // 时间超限（paiza 的 time 是秒）
  if (out.timeSec * 1000 > timeLimitMs * 1.5) {
    return { verdict: 'TLE', message: `用时 ${Math.round(out.timeSec * 1000)} ms，超过限制` };
  }

  // 比较输出
  const got = normalizeOutput(out.stdout);
  const want = normalizeOutput(expected);
  if (got !== want) {
    return {
      verdict: 'WA',
      message: '输出不一致',
      stdout: clamp(out.stdout, 4000),
    };
  }
  return { verdict: 'AC' };
}

/**
 * Special Judge：用 checker 程序判定用户输出是否正确。
 * checker 约定：
 *   stdin 依次接收三段，用单独一行 "===" 分隔：
 *     第 1 段：测试输入
 *     第 2 段：标准答案（参考输出的正确结果）
 *     第 3 段：用户输出
 *   exit code 0 → 通过；非 0 → 错误（stdout/stderr 会作为错误信息展示）
 *
 * @returns {{verdict:string, message?:string, checkerOutput?:string}}
 */
async function spjVerdict({ spjSource, spjLang, input, expected, got, timeLimitMs }) {
  const SEP = '\n===\n';
  const payload = `${input || ''}${SEP}${expected || ''}${SEP}${got || ''}`;

  const out = await paizaRun({
    source: spjSource,
    lang: paizaLang(spjLang || 'cpp'),
    stdin: payload,
  });

  if (!out.ok) {
    return {
      verdict: 'JUDGE_ERROR',
      message: 'SPJ 程序无法运行：' + (out.message || '未知错误'),
    };
  }

  if (out.buildResult && out.buildResult !== 'success') {
    return {
      verdict: 'SPJ_ERROR',
      message: 'SPJ 编译失败',
      checkerOutput: clamp(out.buildStderr || out.buildStdout || '', 4000),
    };
  }

  // 超时保护
  const base = Number(timeLimitMs) || 1000;
  if (Number(out.timeSec) * 1000 > base * 20 + 3000) {
    return { verdict: 'SPJ_ERROR', message: 'SPJ 运行超时' };
  }

  const exitCode = Number(out.exitCode);
  const detail = clamp((out.stdout || '') + (out.stderr ? '\n' + out.stderr : ''), 2000);

  if (exitCode === 0) {
    return { verdict: 'AC', checkerOutput: detail };
  }

  return {
    verdict: 'WA',
    message: `SPJ 判定不通过（退出码 ${exitCode}）`,
    checkerOutput: detail,
    stdout: clamp(got, 4000),
  };
}


/**
 * 判完所有测试点。
 * 并发执行（默认 3 个），失败自动重试一次。
 */
async function judgeAll({ source, langKey, tests, timeLimitMs, memoryKb, spj }) {
  const lang = paizaLang(langKey);
  const results = new Array(tests.length);
  const CONCURRENCY = 5;

  let cursor = 0;
  async function worker() {
    while (true) {
      const i = cursor++;
      if (i >= tests.length) return;
      const t = tests[i];

      let out = await paizaRun({ source, lang, stdin: t.input });
      // 失败重试一次
      if (!out.ok) {
        await new Promise((r) => setTimeout(r, 800));
        out = await paizaRun({ source, lang, stdin: t.input });
      }

      const v0 = verdictOf(out, t.output, timeLimitMs);

      // 有 SPJ 且代码本身跑通了 → 用 checker 判定
      let v = v0;
      if (spj && spj.source && (v0.verdict === 'AC' || v0.verdict === 'WA')) {
        const got = out.stdout == null ? '' : String(out.stdout);
        const sj = await spjVerdict({
          spjSource: spj.source,
          spjLang: spj.language || 'cpp',
          input: t.input,
          expected: t.output,
          got,
          timeLimitMs,
        });
        v = {
          verdict: sj.verdict,
          message: sj.message,
          stdout: sj.stdout || got,
          checkerOutput: sj.checkerOutput,
        };
      }

      results[i] = {
        verdict: v.verdict,
        timeMs: out.ok ? Math.round((out.timeSec || 0) * 1000) : 0,
        memoryKb: out.ok ? (out.memoryKb || 0) : 0,
        detail: {
          stdout: v.stdout || out.stdout || '',
          stderr: v.stderr || out.stderr || '',
          compileOutput: v.compileOutput || '',
          checkerOutput: v.checkerOutput || '',
          message: v.message || '',
          exitCode: out.exitCode,
        },
      };
    }
  }

  const workers = [];
  for (let k = 0; k < Math.min(CONCURRENCY, tests.length); k++) workers.push(worker());
  await Promise.all(workers);

  return results.map((r, i) => r || {
    verdict: 'JUDGE_TIMEOUT', timeMs: 0, memoryKb: 0,
    detail: { message: `第 ${i + 1} 个测试点未完成` },
  });
}

function clamp(s, n) {
  if (!s) return '';
  const t = String(s);
  return t.length > n ? t.slice(0, n) + '\n…（输出过长已截断）' : t;
}

// ---------------- 自动生成测试点 ----------------
// 思路：
//   1. 先用「参考解法 + 简易生成器」批量造候选数据（并发跑，不排队）
//   2. 对每个候选：参考解法跑一遍，若返回 1 或崩了 → 这个测试点不合格，丢弃
//   3. 高效补足：一次提交多个候选，只保留合格的，不够就再生成一批
//   4. 支持限制条件（如 n 的范围）由调用方通过 genSpec 传入
/**
 * 从代码里推断输入变量。
 * 支持：
 *   C/C++  cin >> n >> m >> k;   cin>>a[i];   scanf("%d %d", &n, &m);
 *   Python a, b = map(int, input().split())   n = int(input())
 *   Java   Scanner.nextInt()
 * @returns {{name:string, type:string}[]}
 */
function inferInputVars(code) {
  const src = String(code || '');
  const seen = new Set();
  const out = [];

  const push = (name, type) => {
    const n = String(name || '').trim();
    if (!n) return;
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(n)) return;
    // a[i] / a[1] 这类数组元素，归一化成数组名
    const m = n.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*\[/);
    const base = m ? m[1] : n;
    if (seen.has(base)) return;
    seen.add(base);
    out.push({ name: base, type: m ? 'array' : (type || 'int') });
  };

  // ---- C / C++ cin >> ----
  // 抓每一段 cin >> ... ;（可能跨行）
  const cinRe = /\bcin\s*((?:>>\s*[^;]+?)+);/g;
  let cm;
  while ((cm = cinRe.exec(src)) !== null) {
    const body = cm[1];
    const parts = body.split('>>').map((s) => s.trim()).filter(Boolean);
    for (const p of parts) {
      // 去掉字符串字面量、endl 之类
      if (/^["']/.test(p)) continue;
      if (/^(endl|ends|\n)$/.test(p)) continue;
      // a[i] 形式
      const arr = p.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*\[/);
      if (arr) { push(arr[1], 'array'); continue; }
      // 普通变量（可能带下标或 char）
      const v = p.match(/^([A-Za-z_][A-Za-z0-9_]*)/);
      if (v) push(v[1], 'int');
    }
  }

  // ---- C scanf ----
  const scanfRe = /\bscanf\s*\(\s*"([^"]*)"([^;]*)\)/g;
  let sm;
  while ((sm = scanfRe.exec(src)) !== null) {
    const fmt = sm[1];
    const args = sm[2];
    const specs = (fmt.match(/%[0-9]*[a-zA-Z]/g) || []);
    const argList = args.split(',').slice(1).map((s) => s.trim()).filter(Boolean);
    for (let i = 0; i < argList.length; i++) {
      const a = argList[i];
      const spec = specs[i] || '%d';
      const type = /%[0-9]*l{0,2}[ds]/.test(spec) ? 'int'
        : /%[0-9]*\.?[0-9]*[lf]/.test(spec) ? 'float'
        : /%[0-9]*s/.test(spec) ? 'string'
        : 'int';
      const clean = a.replace(/^&\s*/, '');
      const arr = clean.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*\[/);
      if (arr) { push(arr[1], 'array'); continue; }
      const v = clean.match(/^([A-Za-z_][A-Za-z0-9_]*)/);
      if (v) push(v[1], type);
    }
  }

  // ---- Python input() / split() ----
  // a, b = map(int, input().split())
  const pyTupleRe = /([A-Za-z_][A-Za-z0-9_,\s]*?)\s*=\s*map\s*\(\s*int/;
  const pm = src.match(pyTupleRe);
  if (pm) {
    const names = pm[1].split(',').map((s) => s.trim()).filter(Boolean);
    if (names.length > 1) for (const n of names) push(n, 'int');
  }
  // n = int(input())
  const pySingleRe = /([A-Za-z_][A-Za-z0-9_]*)\s*=\s*int\s*\(\s*input\s*\(\s*\)/g;
  let psm;
  while ((psm = pySingleRe.exec(src)) !== null) push(psm[1], 'int');
  // s = input()
  const pyStrRe = /([A-Za-z_][A-Za-z0-9_]*)\s*=\s*input\s*\(\s*\)/g;
  let pstm;
  while ((pstm = pyStrRe.exec(src)) !== null) push(pstm[1], 'string');
  // list(map(int, input().split()))
  const pyArrRe = /([A-Za-z_][A-Za-z0-9_]*)\s*=\s*list\s*\(\s*map/;
  const parr = src.match(pyArrRe);
  if (parr) push(parr[1], 'array');

  // ---- Java Scanner ----
  const jv = src.match(/([A-Za-z_][A-Za-z0-9_]*)\s*=\s*[A-Za-z_][A-Za-z0-9_]*\.next(Int|Long|Double|)\s*\(/g);
  if (jv) {
    for (const one of jv) {
      const m2 = one.match(/([A-Za-z_][A-Za-z0-9_]*)\s*=\s*/);
      if (m2) push(m2[1], /Double/.test(one) ? 'float' : 'int');
    }
  }

  return out;
}

/**
 * 从代码里推断「输入结构」，能识别循环读入。
 * 输出符合 parseInputSpec 语法的文本，例如：
 *   n
 *   a[n]
 *   g[m][n]
 */
function inferInputSpec(code) {
  const src = String(code || '');
  const lines = [];
  const emittedVars = new Set();
  const emittedArrays = new Set();

  /** 往前找最近的 k 层 for 循环的上界变量 */
  function enclosingLoopVars(pos, k) {
    const out = [];
    let searchFrom = pos;
    for (let depth = 0; depth < k; depth++) {
      const idx = src.lastIndexOf('for', searchFrom);
      if (idx < 0) break;
      const seg = src.slice(idx, idx + 160);
      const m = seg.match(/<=?\s*([A-Za-z_][A-Za-z0-9_]*)/);
      if (!m) break;
      out.push(m[1]);
      searchFrom = idx - 1;   // 跳过当前 for，否则会重复找到它
    }
    return out;
  }

  // ---- 收集所有数组/矩阵读入 ----
  const arrayReads = [];
  const scalarReads = [];

  function noteRead(base, dims, pos, stmtId) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(base)) return;
    if (dims.length === 0) {
      if (!emittedVars.has(base)) scalarReads.push({ name: base, stmt: stmtId != null ? stmtId : pos });
      return;
    }
    if (dims.length === 1) {
      const loops = enclosingLoopVars(pos, 1);
      const cnt = loops[0] || null;
      if (cnt && !/^\d+$/.test(cnt)) arrayReads.push({ base, kind: 'array', count: cnt, order: pos });
    } else {
      const loops = enclosingLoopVars(pos, 2);
      const rows = loops[1] || (dims[0] && !/^\d+$/.test(dims[0]) ? dims[0] : null);
      const cols = loops[0] || (dims[1] && !/^\d+$/.test(dims[1]) ? dims[1] : null);
      if (rows && cols && !/^\d+$/.test(rows) && !/^\d+$/.test(cols)) {
        arrayReads.push({ base, kind: 'matrix', rows, cols, order: pos });
      }
    }
  }

  // cin >>
  const cinRe = /\bcin\s*((?:>>\s*[^;]+?)+);/g;
  let cm;
  while ((cm = cinRe.exec(src)) !== null) {
    const body = cm[1];
    for (const p of body.split('>>').map((s) => s.trim()).filter(Boolean)) {
      const m = p.match(/^([A-Za-z_][A-Za-z0-9_]*)((?:\[[^\]]*\])*)/);
      if (!m) continue;
      const dims = (m[2].match(/\[([^\]]*)\]/g) || []).map((s) => s.slice(1, -1).trim());
      noteRead(m[1], dims, cm.index, cm.index);
    }
  }

  // scanf
  const scanfRe = /\bscanf\s*\(\s*"([^"]*)"\s*,([^;]*)\)/g;
  let sm;
  while ((sm = scanfRe.exec(src)) !== null) {
    const args = sm[2].split(',').map((s) => s.trim()).filter(Boolean);
    for (const a of args) {
      const clean = a.replace(/^&\s*/, '').trim();
      const m = clean.match(/^([A-Za-z_][A-Za-z0-9_]*)((?:\[[^\]]*\])*)/);
      if (!m) continue;
      const dims = (m[2].match(/\[([^\]]*)\]/g) || []).map((s) => s.slice(1, -1).trim());
      noteRead(m[1], dims, sm.index, sm.index);
    }
  }

  // Python: a = list(map(int, input().split()))  /  for i in range(n): a.append(...)
  const pyArr = /([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(?:list\s*\(\s*)?map\s*\(\s*int/.exec(src);
  if (pyArr) {
    const before = src.slice(0, pyArr.index);
    const nm = before.match(/range\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*\)/);
    if (nm) arrayReads.push({ base: pyArr[1], kind: 'array', count: nm[1], order: pyArr.index });
  }
  const pyLoop = /([A-Za-z_][A-Za-z0-9_]*)\s*=\s*\[\s*\]/.exec(src);
  if (pyLoop) {
    const nm = src.match(/range\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*\)/);
    if (nm) arrayReads.push({ base: pyLoop[1], kind: 'array', count: nm[1], order: pyLoop.index });
  }

  // ---- 组装输出：先标量，再数组/矩阵 ----
  // ---- 组装输出：先标量（按读入语句分组），再数组/矩阵 ----
  const arrayNames = new Set(arrayReads.map((a) => a.base));
  const groups = new Map();
  for (const s of scalarReads) {
    if (arrayNames.has(s.name)) continue;
    if (emittedVars.has(s.name)) continue;
    const key = s.stmt;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }
  for (const [, arr] of groups) {
    const names = [];
    for (const s of arr) {
      if (emittedVars.has(s.name)) continue;
      emittedVars.add(s.name);
      names.push(s.name);
    }
    if (names.length) lines.push(names.join(' '));
  }
  arrayReads.sort((a, b) => a.order - b.order);
  for (const a of arrayReads) {
    if (emittedArrays.has(a.base)) continue;
    emittedArrays.add(a.base);
    if (!emittedVars.has(a.count || a.rows)) {
      // 计数变量若还没出现在前面，补一行
      const cnts = a.kind === 'array' ? [a.count] : [a.rows, a.cols];
      const missing = cnts.filter((c) => c && !emittedVars.has(c));
      if (missing.length) {
        lines.push(missing.join(' '));
        for (const c of missing) emittedVars.add(c);
      }
    }
    lines.push(a.kind === 'array' ? `${a.base}[${a.count}]` : `${a.base}[${a.rows}][${a.cols}]`);
  }

  return lines.join('\n');
}

/**
 * 按「输入格式」描述生成一行数据。
 * fmt 是变量名列表，如 "n m k"，支持显式换行（\n）。
 * 返回一行字符串。
 */
function genByVars(vars, bounds) {
  const b = bounds || {};
  const v = b.value || {};
  const fallbackLo = Number.isFinite(Number(v.min)) ? Number(v.min) : 1;
  const fallbackHi = Number.isFinite(Number(v.max)) ? Number(v.max) : 100;
  const nLo = Number.isFinite(Number(b.nMin)) ? Number(b.nMin) : 1;
  const nHi = Number.isFinite(Number(b.nMax)) ? Number(b.nMax) : 10;
  // 每个变量单独的范围（前端可逐个设置）
  const ranges = b.varRanges || {};

  /** 取某个变量的 [lo, hi] */
  const rangeOf = (name) => {
    const r = ranges[name];
    if (r && Number.isFinite(Number(r.min)) && Number.isFinite(Number(r.max))) {
      const a = Number(r.min);
      const c = Number(r.max);
      return a <= c ? [a, c] : [c, a];
    }
    return [fallbackLo, fallbackHi];
  };

  // n 的值：优先用 varRanges.n，否则用 nMin/nMax
  let n;
  if (ranges.n && Number.isFinite(Number(ranges.n.min)) && Number.isFinite(Number(ranges.n.max))) {
    const a = Number(ranges.n.min);
    const c = Number(ranges.n.max);
    n = randInt(Math.min(a, c), Math.max(a, c));
  } else {
    n = randInt(nLo, Math.max(nLo, nHi));
  }

  const parts = [];
  for (const name of vars) {
    const [lo, hi] = rangeOf(name);

    // n 直接用上面算好的
    if (name === 'n') { parts.push(String(n)); continue; }

    // 数组类变量：输出 n 个数
    if (/^(a|arr|nums|list|v|w|vec|b|d)$/i.test(name)) {
      const arr = [];
      for (let i = 0; i < n; i++) arr.push(String(randInt(lo, hi)));
      parts.push(arr.join(' '));
      continue;
    }

    parts.push(String(randInt(lo, hi)));
  }
  return parts.join(' ');
}


/** 把「按变量生成」的结果按用户指定的换行切分 */
/**
 * 解析「输入结构」描述。
 * 语法（每行 = 输出的一行）：
 *   n            一个整数
 *   n m          同一行两个整数
 *   a[n]         一行 n 个整数
 *   g[m][n]      m 行，每行 n 个整数
 * 方括号里的名字必须是前面出现过的计数变量。
 * @returns {{tokens: Array<{kind:'scalar'|'array'|'matrix', name:string, count?:string, rows?:string, cols?:string}>}[]}
 */
function parseInputSpec(text) {
  const rawLines = String(text || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const out = [];
  for (const line of rawLines) {
    // 允许用逗号或空格分隔同一行的多个 token
    const parts = line.split(/[\s,]+/).filter(Boolean);
    const tokens = [];
    for (const p of parts) {
      const m = p.match(/^([A-Za-z_][A-Za-z0-9_]*)((?:\[[A-Za-z_0-9]+\])*)$/);
      if (!m) continue;
      const name = m[1];
      const dims = (m[2].match(/\[([A-Za-z_0-9]+)\]/g) || []).map((s) => s.slice(1, -1));
      if (dims.length === 0) tokens.push({ kind: 'scalar', name });
      else if (dims.length === 1) tokens.push({ kind: 'array', name, count: dims[0] });
      else tokens.push({ kind: 'matrix', name, rows: dims[0], cols: dims[1] });
    }
    if (tokens.length) out.push({ tokens });
  }
  return out;
}

/** 从结构描述里取出所有变量名，并区分「计数」与「数据」 */
function specVars(specLines) {
  const counts = new Set();
  const scalars = new Set();
  const arrays = new Set();
  for (const { tokens } of specLines) {
    for (const t of tokens) {
      if (t.kind === 'scalar') scalars.add(t.name);
      if (t.kind === 'array') {
        arrays.add(t.name);
        if (!/^\d+$/.test(t.count)) counts.add(t.count);
      }
      if (t.kind === 'matrix') {
        arrays.add(t.name);
        if (!/^\d+$/.test(t.rows)) counts.add(t.rows);
        if (!/^\d+$/.test(t.cols)) counts.add(t.cols);
      }
    }
  }
  return { counts: [...counts], scalars: [...scalars], arrays: [...arrays] };
}

/**
 * 按结构描述生成一份输入。
 * @param {Array} specLines parseInputSpec 的结果
 * @param {object} bounds { varRanges: {name:{min,max}}, value:{min,max} }
 */
function genBySpec(specLines, bounds) {
  const b = bounds || {};
  const ranges = b.varRanges || {};
  const val = b.value || {};
  const vLo = Number.isFinite(Number(val.min)) ? Number(val.min) : 1;
  const vHi = Number.isFinite(Number(val.max)) ? Number(val.max) : 100;
  const values = {};

  /** 计数变量的范围：默认 1..10，避免数组过大 */
  const countRange = (name) => {
    const r = ranges[name];
    if (r && Number.isFinite(Number(r.min)) && Number.isFinite(Number(r.max))) {
      const a = Number(r.min);
      const c = Number(r.max);
      return [Math.min(a, c), Math.max(a, c)];
    }
    return [1, 10];
  };

  const resolve = (name) => {
    // 字面数字维度，如 abc[T][3] 里的 3
    if (/^\d+$/.test(String(name))) return Number(name);
    if (values[name] != null) return values[name];
    const [lo, hi] = countRange(name);
    const v = randInt(lo, hi);
    values[name] = v;
    return v;
  };

  const elem = () => String(randInt(vLo, vHi));

  const outLines = [];
  for (const { tokens } of specLines) {
    const matrix = tokens.find((t) => t.kind === 'matrix');
    const rest = tokens.filter((t) => t !== matrix);

    // 同一行里的标量/数组先输出
    if (rest.length) {
      const parts = [];
      for (const t of rest) {
        if (t.kind === 'scalar') parts.push(String(resolve(t.name)));
        else {
          const n = resolve(t.count);
          const arr = [];
          for (let i = 0; i < n; i++) arr.push(elem());
          parts.push(arr.join(' '));
        }
      }
      outLines.push(parts.join(' '));
    }

    if (matrix) {
      const rows = resolve(matrix.rows);
      const cols = resolve(matrix.cols);
      for (let r = 0; r < rows; r++) {
        const row = [];
        for (let c = 0; c < cols; c++) row.push(elem());
        outLines.push(row.join(' '));
      }
    }
  }
  return outLines.join('\n');
}

function applyLineBreaks(valsText, lineSpec) {
  // lineSpec 形如 "n\nm k"，用 \n 分隔每组变量
  const groups = String(lineSpec || '').split(/\\n|\n/).map((s) => s.trim());
  if (groups.length <= 1) return valsText + '\n';
  // valsText 是按空格分隔的所有值；按变量数分组重新拼
  const all = valsText.trim().split(/\s+/);
  const out = [];
  let idx = 0;
  for (const g of groups) {
    const cnt = g.split(/\s+/).filter(Boolean).length;
    if (cnt <= 0) continue;
    out.push(all.slice(idx, idx + cnt).join(' '));
    idx += cnt;
  }
  if (idx < all.length) out.push(all.slice(idx).join(' '));
  return out.join('\n') + '\n';
}


/** 生成一个 [min,max] 范围内的随机整数 */
function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * 按 spec 生成一个输入。
 * spec.gen 是生成器类型：
 *   'ints'      n 个随机整数（spec.count 可为区间）
 *   'array'     一行 n 个数
 *   'lines'     多行，每行一个数
 *   'matrix'    n×m 矩阵
 *   'string'    小写字母串
 *   'custom'    用户自己写的一行表达式占位（暂不支持）
 */
function generateInput(spec) {
  const t = spec.gen || 'ints';

  const pickN = () => {
    const lo = Number(spec.nMin) || 1;
    const hi = Number(spec.nMax) || lo;
    return randInt(lo, hi);
  };
  const pickV = () => {
    const lo = Number(spec.vMin);
    const hi = Number(spec.vMax);
    if (Number.isFinite(lo) && Number.isFinite(hi)) return randInt(lo, hi);
    if (Number.isFinite(lo)) return lo + randInt(0, 1000);
    if (Number.isFinite(hi)) return hi - randInt(0, 1000);
    return randInt(-1000, 1000);
  };

  if (t === 'ints') {
    const n = pickN();
    const vals = [];
    for (let i = 0; i < n; i++) vals.push(pickV());
    return spec.multiline ? vals.join('\n') + '\n' : vals.join(' ') + '\n';
  }
  if (t === 'array') {
    const n = pickN();
    const vals = [];
    for (let i = 0; i < n; i++) vals.push(pickV());
    return `${n}\n${vals.join(' ')}\n`;
  }
  if (t === 'lines') {
    const n = pickN();
    const out = [String(n)];
    for (let i = 0; i < n; i++) out.push(String(pickV()));
    return out.join('\n') + '\n';
  }
  if (t === 'matrix') {
    const n = pickN();
    const m = randInt(Number(spec.mMin) || 1, Number(spec.mMax) || (Number(spec.nMax) || 5));
    const rows = [`${n} ${m}`];
    for (let i = 0; i < n; i++) {
      const row = [];
      for (let j = 0; j < m; j++) row.push(pickV());
      rows.push(row.join(' '));
    }
    return rows.join('\n') + '\n';
  }
  if (t === 'string') {
    const n = pickN();
    let s = '';
    for (let i = 0; i < n; i++) s += String.fromCharCode(97 + randInt(0, Number(spec.alphabet) || 25));
    return s + '\n';
  }
  // 未知类型，按 ints 处理
  return pickV() + '\n';
}

/**
 * 批量生成测试点。
 * @param {object} opt
 * @param {string} opt.reference 参考解法源码
 * @param {string} opt.lang 语言 key
 * @param {object} opt.spec 生成规则
 * @param {number} opt.count 想要多少个测试点
 * @param {number} opt.timeLimit 时限
 * @returns {{ok:boolean, tests?:Array, message?:string, stats?:object}}
 */
async function generateTests(opt) {
  const reference = String(opt.reference || '');
  if (!reference.trim()) return { ok: false, message: '参考解法不能为空' };
  const langKey = String(opt.lang || 'cpp');
  const spec = opt.spec || {};
  const want = Math.max(1, Math.min(50, Number(opt.count) || 10));
  const timeLimit = Number(opt.timeLimit) || DEFAULT_TIME_LIMIT;

  // 输入变量：用户指定的优先，否则从参考代码里推断
  let vars = Array.isArray(spec.vars) && spec.vars.length
    ? spec.vars.map((s) => String(s).trim()).filter(Boolean)
    : null;
  let inferred = false;
  if (!vars || !vars.length) {
    const found = inferInputVars(reference);
    vars = found.map((x) => x.name);
    inferred = true;
  }

  // 结构描述（支持 a[n] / g[m][n] 循环输入），优先于扁平变量列表
  const specText = String(spec.specText || '').trim();
  let parsedSpec = specText ? parseInputSpec(specText) : [];

  if (!vars || !vars.length) {
    // 没变量时，尝试用循环结构识别
    const auto = inferInputSpec(reference);
    if (auto) {
      const p = parseInputSpec(auto);
      if (p.length) parsedSpec = p;
    }
  }

  if ((!vars || !vars.length) && !parsedSpec.length) {
    return {
      ok: false,
      message: '没能从参考解法里识别出输入变量。请在「输入结构」里手动写，例如 n 换行 a[n]。',
    };
  }

  // 换行模式：spec.lines 形如 "n\nm k"；为空则全部放一行
  const lineSpec = String(spec.lines || '').trim();

  // parsedSpec 已在上面解析好；这里补齐变量列表方便前端展示范围
  if (parsedSpec.length) {
    const sv = specVars(parsedSpec);
    vars = [...new Set([...sv.scalars, ...sv.counts, ...sv.arrays])];
  }

  const makeOne = () => {
    if (parsedSpec.length) return genBySpec(parsedSpec, spec) + '\n';
    const raw = genByVars(vars, spec);
    if (lineSpec) return applyLineBreaks(raw, lineSpec);
    return raw + '\n';
  };

  const accepted = [];
  const rejectSamples = [];
  let attempts = 0;
  const MAX_ATTEMPTS = want * 12;      // 最多尝试次数，防止死循环
  const BATCH = 6;                     // 每批并发数

  while (accepted.length < want && attempts < MAX_ATTEMPTS) {
    // 造一批候选
    const batch = [];
    for (let i = 0; i < BATCH && attempts < MAX_ATTEMPTS; i++) {
      batch.push(makeOne());
      attempts++;
    }

    // 并发跑参考解法
    const outs = await Promise.all(batch.map((stdin) => paizaRun({
      source: reference, lang: paizaLang(langKey), stdin,
    })));

    for (let i = 0; i < batch.length; i++) {
      const out = outs[i];
      if (!out.ok) {
        if (rejectSamples.length < 3) rejectSamples.push({ reason: out.message || '判题失败', input: batch[i] });
        continue;
      }
      // 参考解法编译失败 → 直接报错（配置问题）
      if (out.buildResult && out.buildResult !== 'success') {
        return {
          ok: false,
          message: '参考解法编译失败：' + clamp(out.buildStderr || '', 800),
        };
      }
      // 运行失败或退出码是 1 → 这个测试点不合格
      if (out.result === 'failure' || out.exitCode !== 0) {
        if (rejectSamples.length < 3) {
          rejectSamples.push({
            reason: `返回 ${out.exitCode}${out.stderr ? '：' + clamp(out.stderr, 120) : ''}`,
            input: batch[i],
          });
        }
        continue;
      }
      // 超时也不合格
      if (Number(out.timeSec) * 1000 > timeLimit * 1.5) {
        if (rejectSamples.length < 3) rejectSamples.push({ reason: '参考解法超时', input: batch[i] });
        continue;
      }
      accepted.push({ input: batch[i], output: normalizeTrailing(out.stdout) });
    }
  }

  if (accepted.length === 0) {
    return {
      ok: false,
      message: `连续 ${attempts} 次生成都失败。参考解法可能对大部分数据都返回 1（不合法标记），或生成范围太宽。`,
      stats: { attempts, accepted: 0, rejected: rejectSamples },
    };
  }

  return {
    ok: true,
    // 批处理会多造几个，这里截到用户要的数量
    tests: accepted.slice(0, want),
    stats: {
      attempts,
      accepted: Math.min(accepted.length, want),
      rejected: rejectSamples,
      wanted: want,
      vars,
      inferred,
      lines: lineSpec,
    },
    message: accepted.length < want
      ? `只生成了 ${accepted.length} / ${want} 个（尝试 ${attempts} 次）`
      : `生成 ${Math.min(accepted.length, want)} 个测试点，尝试 ${attempts} 次`,
  };
}

/** 输出末尾统一加一个换行，保持比对一致 */
function normalizeTrailing(s) {
  const t = String(s == null ? '' : s).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  return t.endsWith('\n') ? t : t + '\n';
}

/**
 * 半自动生成：给定若干组输入 + AC 参考代码，用参考代码跑出对应输出。
 * @param {object} opt
 * @param {string} opt.reference 参考解法（保证正确的代码）
 * @param {string} opt.lang 语言 key
 * @param {string[]} opt.inputs 若干组输入
 * @returns {{ok:boolean, tests?:Array, message?:string, failed?:Array}}
 */
async function generateOutputs({ reference, lang, inputs }) {
  const ref = String(reference || '');
  if (!ref.trim()) return { ok: false, message: '参考解法不能为空' };
  const list = Array.isArray(inputs) ? inputs : [];
  if (!list.length) return { ok: false, message: '还没有输入数据' };
  if (list.length > 99) return { ok: false, message: '最多 99 组数据' };

  const langKey = String(lang || 'cpp');
  const tests = [];
  const failed = [];

  // 并发跑，每批 5 个
  const BATCH = 5;
  for (let start = 0; start < list.length; start += BATCH) {
    const chunk = list.slice(start, start + BATCH);
    const outs = await Promise.all(chunk.map((stdin) => paizaRun({
      source: ref,
      lang: paizaLang(langKey),
      stdin: String(stdin || ''),
    })));

    for (let i = 0; i < chunk.length; i++) {
      const idx = start + i;
      const out = outs[i];
      const stdin = String(chunk[i] || '');

      if (!out.ok) {
        failed.push({ index: idx + 1, reason: out.message || '判题服务失败', input: stdin });
        continue;
      }
      if (out.buildResult && out.buildResult !== 'success') {
        return {
          ok: false,
          message: '参考解法编译失败：' + clamp(out.buildStderr || '', 800),
        };
      }
      if (out.result === 'failure' || Number(out.exitCode) !== 0) {
        failed.push({
          index: idx + 1,
          reason: `参考解法返回 ${out.exitCode}${out.stderr ? '：' + clamp(out.stderr, 120) : ''}`,
          input: stdin,
        });
        continue;
      }
      tests.push({
        input: stdin,
        output: normalizeTrailing(out.stdout),
      });
    }
  }

  if (!tests.length) {
    return {
      ok: false,
      message: '全部输入都跑失败了，请检查参考解法能否处理这些输入',
      failed,
    };
  }

  return {
    ok: true,
    tests,
    failed,
    message: failed.length
      ? `生成 ${tests.length} 组，${failed.length} 组失败`
      : `生成 ${tests.length} 组数据`,
  };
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
      `SELECT tests, time_limit, memory_limit, spj_source, spj_language FROM social.oj_problems WHERE slug = ${lit(checkSlug(slug))} LIMIT 1`,
    );
    const tRow = parseRows(tRes)[0];
    const tests = tRow ? (parseMaybeJson(tRow.tests) || []) : [];
    if (!tests.length) throw new Error('这道题还没有测试数据，暂时不能判题');

    const timeLimit = Number(tRow.time_limit) || prob.timeLimit || 2000;
    const memLimit = Number(tRow.memory_limit) || prob.memoryLimit || 131072;

    // 一次批量判完所有测试点（网络往返从 N 次降到 2 次）
    const results = await judgeAll({
      source,
      langKey: language,
      tests,
      timeLimitMs: timeLimit,
      memoryKb: memLimit,
      spj: tRow && tRow.spj_source ? { source: tRow.spj_source, language: tRow.spj_language || 'cpp' } : null,
    });

    let finalVerdict = 'AC';
    let maxTime = 0;
    let maxMem = 0;
    const caseResults = [];

    for (let i = 0; i < results.length; i++) {
      const r = results[i];
      const t = tests[i];
      if (r.timeMs > maxTime) maxTime = r.timeMs;
      if (r.memoryKb > maxMem) maxMem = r.memoryKb;
      caseResults.push({
        index: i + 1,
        verdict: r.verdict,
        timeMs: r.timeMs,
        memoryKb: r.memoryKb,
        input: clamp(t.input, 400),
        expected: clamp(t.output, 400),
        stdout: r.detail.stdout || '',
        stderr: r.detail.stderr || '',
        compileOutput: r.detail.compileOutput || '',
        message: r.detail.message || '',
      });
      if (r.verdict !== 'AC' && finalVerdict === 'AC') {
        finalVerdict = r.verdict === 'CE' ? 'CE' : r.verdict;
      }
    }

    const passedCount = caseResults.filter((x) => x.verdict === 'AC').length;
    const firstFail = caseResults.find((x) => x.verdict !== 'AC') || null;

    const detail = {
      passed: passedCount,
      total: tests.length,
      // 每个测试点的完整详情（含输入/期望/实际输出），前端可逐点展开
      cases: caseResults.map((x) => ({
        index: x.index,
        verdict: x.verdict,
        timeMs: x.timeMs,
        memoryKb: x.memoryKb,
        input: x.input,
        expected: x.expected,
        stdout: x.stdout,
        stderr: x.stderr,
        compileOutput: x.compileOutput,
        message: x.message,
      })),
      fail: firstFail ? {
        index: firstFail.index,
        total: tests.length,
        input: firstFail.input,
        expected: firstFail.expected,
        stdout: firstFail.stdout,
        stderr: firstFail.stderr,
        compileOutput: firstFail.compileOutput,
        message: firstFail.message,
        verdict: firstFail.verdict,
      } : undefined,
      message: finalVerdict === 'AC'
        ? `全部 ${tests.length} 个测试点通过`
        : `通过 ${passedCount} / ${tests.length} 个测试点`,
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

  /**
   * 自测：用自己给的输入跑一遍代码，只返回运行结果，不判题、不入库。
   * 用于「自测」面板和「样例一键运行」。
   */
  async run({ username, language, source, input, timeLimit }) {
    const lang = LANG_BY_KEY.get(String(language || 'cpp'));
    if (!lang) throw new Error('不支持的语言');
    const code = String(source || '');
    if (!code.trim()) throw new Error('代码是空的');
    if (code.length > 20000) throw new Error('代码过长（上限 20000 字符）');
    const stdin = String(input == null ? '' : input);
    if (stdin.length > 100000) throw new Error('输入过长（上限 100000 字符）');

    const t0 = Date.now();
    const out = await paizaRun({
      source: code,
      lang: paizaLang(lang.key || lang),
      stdin,
    });
    const elapsed = Date.now() - t0;

    if (!out.ok) {
      return {
        ok: true,
        result: {
          status: 'JUDGE_ERROR',
          message: out.message || '判题服务不可用',
          stdout: '',
          stderr: '',
          compileOutput: '',
          timeMs: elapsed,
          memoryKb: 0,
          exitCode: null,
        },
      };
    }

    // 编译失败
    if (out.buildResult && out.buildResult !== 'success') {
      return {
        ok: true,
        result: {
          status: 'CE',
          message: '编译错误',
          stdout: '',
          stderr: '',
          compileOutput: clamp(out.buildStderr || out.buildStdout || '', 12000),
          timeMs: elapsed,
          memoryKb: 0,
          exitCode: null,
        },
      };
    }

    // 运行失败
    if (out.result === 'failure' || Number(out.exitCode) !== 0) {
      const errText = String(out.stderr || '') + String(out.buildStderr || '');
      const isTimeout = /timeout|Time Limit|killed/i.test(errText);
      return {
        ok: true,
        result: {
          status: isTimeout ? 'TLE' : 'RE',
          message: isTimeout ? '运行超时' : `运行时错误（退出码 ${out.exitCode}）`,
          stdout: clamp(out.stdout, 40000),
          stderr: clamp(out.stderr, 12000),
          compileOutput: '',
          timeMs: Math.round(Number(out.timeSec || 0) * 1000) || elapsed,
          memoryKb: Math.round(Number(out.memoryKb || 0)),
          exitCode: Number(out.exitCode),
        },
      };
    }

    return {
      ok: true,
      result: {
        status: 'OK',
        message: '运行完成',
        stdout: clamp(out.stdout, 40000),
        stderr: clamp(out.stderr, 12000),
        compileOutput: '',
        timeMs: Math.round(Number(out.timeSec || 0) * 1000),
        memoryKb: Math.round(Number(out.memoryKb || 0)),
        exitCode: 0,
        input,
      },
    };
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
    const rows = parseRows(res);
    // 顺便把题目标题查出来，前端不用再单独取
    const allSlugs = [...new Set(rows.flatMap((r) => parseMaybeJson(r.problems) || []))];
    const info = new Map();
    if (allSlugs.length) {
      const q = await run(
        `SELECT slug, title, COALESCE(code, '') AS code, difficulty
           FROM social.oj_problems
          WHERE slug IN (${allSlugs.map((s) => lit(s)).join(',')})`,
      );
      for (const r2 of parseRows(q)) info.set(r2.slug, r2);
    }
    return rows.map((r) => {
      const s = new Date(r.starts_at).getTime();
      const e = new Date(r.ends_at).getTime();
      const slugs = parseMaybeJson(r.problems) || [];
      return {
        slug: r.slug,
        title: r.title,
        startsAt: s,
        endsAt: e,
        problems: slugs,
        problemList: slugs.map((sg, i) => {
          const meta = info.get(sg);
          const score = normScore(meta ? meta.difficulty : 0);
          return {
            slug: sg,
            label: String.fromCharCode(65 + i),
            title: meta ? meta.title : sg,
            code: meta ? meta.code : '',
            difficulty: score,
            difficultyLabel: diffBandOf(score).label,
          };
        }),
        status: now < s ? 'upcoming' : now > e ? 'ended' : 'running',
      };
    });
  },

  async create({ slug, title, startsAt, endsAt, problems: list }, username) {
    await ensureSchema();
    checkSlug(slug);
    if (!title) throw new Error('比赛名不能为空');
    if (!(startsAt < endsAt)) throw new Error('结束时间必须晚于开始时间');

    // 比赛只能用「比赛赛题」，且必须真实存在
    const picked = Array.isArray(list) ? list.map((s) => String(s)) : [];
    if (!picked.length) throw new Error('比赛至少要有 1 道题');
    const check = await run(
      `SELECT slug, COALESCE(problem_type, 'normal') AS t
         FROM social.oj_problems
        WHERE slug IN (${picked.map((s) => lit(s)).join(',')})`,
    );
    const bySlug = new Map(parseRows(check).map((r) => [r.slug, r.t]));
    const missing = picked.filter((s) => !bySlug.has(s));
    if (missing.length) throw new Error('这些题不存在：' + missing.join('、'));
    const notContest = picked.filter((s) => bySlug.get(s) !== 'contest');
    if (notContest.length) {
      throw new Error('比赛只能用「比赛赛题」，这些不是：' + notContest.join('、'));
    }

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
  DIFF_BANDS,
  diffBandOf,
  normScore,
  /**
   * 迁移：把旧的字符串难度（intro/popular/...）换算成 0~1000 分数。
   * 只改 difficulty 字段，不动其它数据。
   */
  /**
   * 按 slug 精确写入难度分。
   * 写完后把结果读回来校验，避免“看起来成功但没写进去”。
   */
  async applyScores(map) {
    await ensureSchema();
    const m = map || {};
    const slugs = Object.keys(m);
    if (!slugs.length) return { ok: false, message: '没有要写入的分数' };

    // 先确认这些 slug 都存在
    const existRes = await run(
      `SELECT slug FROM social.oj_problems WHERE slug IN (${slugs.map((s) => lit(s)).join(',')})`,
    );
    const exist = new Set(parseRows(existRes).map((r) => String(r.slug)));
    const missing = slugs.filter((s) => !exist.has(s));

    const written = [];
    for (const slug of slugs) {
      if (!exist.has(slug)) continue;
      const raw = Number(m[slug]);
      if (!Number.isFinite(raw)) continue;
      const score = Math.max(0, Math.min(1000, Math.round(raw)));
      await run(
        `UPDATE social.oj_problems SET difficulty = ${lit(String(score))} WHERE slug = ${lit(slug)}`,
      );
      written.push({ slug, score });
    }

    // 读回校验
    const checkRes = await run(
      `SELECT slug, difficulty FROM social.oj_problems WHERE slug IN (${slugs.map((s) => lit(s)).join(',')})`,
    );
    const actual = {};
    for (const r of parseRows(checkRes)) {
      actual[r.slug] = String(r.difficulty);
    }
    const mismatch = written.filter((w) => actual[w.slug] !== String(w.score));

    return {
      ok: mismatch.length === 0,
      count: written.length,
      missing,
      mismatch: mismatch.map((w) => `${w.slug}: 期望 ${w.score} 实际 ${actual[w.slug]}`),
      actual,
    };
  },

  async migrateDifficulty() {
    await ensureSchema();
    const rows = parseRows(await run(
      `SELECT slug, difficulty FROM social.oj_problems`,
    ));
    let changed = 0;
    const detail = [];
    for (const r of rows) {
      const oldVal = String(r.difficulty == null ? '' : r.difficulty);
      // 已经是纯数字就跳过
      if (/^\d+$/.test(oldVal)) continue;
      const score = normScore(oldVal);
      await run(`UPDATE social.oj_problems SET difficulty = ${lit(String(score))} WHERE slug = ${lit(r.slug)}`);
      detail.push(`${r.slug}: ${oldVal} → ${score}`);
      changed++;
    }
    return { changed, detail, total: rows.length };
  },
  /** 半自动生成：输入 + AC 代码 → 输出 */
  generateOutputs,

  /** 只从代码推断输入变量（不生成数据） */
  async inferVars({ code }) {
    const src = String(code || '');
    const found = inferInputVars(src);
    // 结构识别（支持循环读入的一维/二维）
    let specText = '';
    try { specText = inferInputSpec(src); } catch { specText = ''; }
    const specNames = specText
      ? [...new Set(specText.split(/\s+/).flatMap((t) => {
        const m = t.match(/^([A-Za-z_][A-Za-z0-9_]*)/);
        return m ? [m[1]] : [];
      }))]
      : [];
    const vars = [...new Set([...found.map((x) => x.name), ...specNames])];
    return {
      ok: true,
      vars,
      specText: specText || vars.join(' '),
      detail: found,
      lines: vars.join(' '),
    };
  },

  /** 自动生成测试点（管理端） */
  generateTests,
  /** 健康检查：真实跑一次 1+1，确认判题链路通 */
  async ping() {
    const t0 = Date.now();
    const probe = await paizaRun({ source: 'print(1+1)', lang: 'python3', stdin: '' });
    const ms = Date.now() - t0;
    const out = probe.ok ? String(probe.stdout || '').trim() : '';
    return {
      backend: 'paiza.io',
      backendUrl: `https://${PAIZA_HOST}`,
      reachable: probe.ok && out === '2',
      latencyMs: ms,
      message: probe.ok
        ? (out === '2' ? 'ok' : `输出异常：${out.slice(0, 40)}`)
        : (probe.message || '判题服务不可用'),
      languages: LANGUAGES,
    };
  },
};

module.exports = { oj, DIFF_BANDS, diffBandOf, normScore, DEFAULT_TIME_LIMIT, __test__: { paizaRun, verdictOf, judgeAll, normalizeOutput, generateTests, generateInput, inferInputVars, genByVars, applyLineBreaks, generateOutputs, spjVerdict, parseInputSpec, specVars, genBySpec, inferInputSpec } };
