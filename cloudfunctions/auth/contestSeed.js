// 思维热身赛：5 道原创观察/构造题
// 参考解用 JS 实现，测试数据在本地生成，不依赖在线判题。
const { run, parseRows } = require('./social.js');

function lit(s) {
  if (s == null) return 'NULL';
  return `'${String(s).replace(/'/g, "''")}'`;
}
function litJson(o) {
  return `${lit(JSON.stringify(o == null ? null : o))}::jsonb`;
}

/** 确定性伪随机，保证每次生成同样的数据 */
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
const ri = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));

// ---------------------------------------------------------------- 题目定义

const PROBLEMS = [
  // ============ 1. 翻转矩阵 ============
  {
    slug: 'flip-matrix',
    title: '翻转矩阵',
    difficulty: 240,
    tags: ['思维', '构造', '矩阵'],
    statement: `小 A 有一个 $n \\times m$ 的 01 矩阵，初始每个格子都是 $0$ 或 $1$。

他可以做任意多次这样的操作：选定一整行或一整列，把这一行（列）里的所有数字取反（$0$ 变 $1$，$1$ 变 $0$）。

小 A 希望最终矩阵**全部变成 $1$**。他想知道最少需要操作多少次。

如果无论如何都做不到，输出 $-1$。`,
    inputFormat: `第一行两个整数 $n, m$。
接下来 $n$ 行，每行一个长度为 $m$ 的 01 串。`,
    outputFormat: `一行一个整数，表示最少操作次数；不可能则输出 $-1$。`,
    hint: `想一想：行与行之间必须满足什么关系？

固定第一行翻不翻，其余每一行翻不翻就被唯一确定了。`,
    samples: [
      { input: '2 2\n00\n11\n', output: '1\n', note: '把第 1 行整行翻一次就全是 1 了' },
      { input: '2 2\n01\n10\n', output: '2\n', note: '翻第 1 行再翻第 2 列（或翻第 1 列再翻第 2 行）' },
    ],
    /** 参考解 */
    solve(text) {
      const lines = text.trim().split('\n').map((s) => s.trim()).filter(Boolean);
      const [n, m] = lines[0].split(/\s+/).map(Number);
      const a = [];
      for (let i = 0; i < n; i++) {
        const row = lines[i + 1];
        a.push(row.split('').map((c) => Number(c)));
      }
      // 目标：a[i][j] ^ r[i] ^ c[j] = 1  →  r[i] ^ c[j] = 1 - a[i][j]
      const b = a.map((r) => r.map((v) => 1 - v));
      // 可行性：b[i][j] ^ b[i][0] ^ b[0][j] ^ b[0][0] == 0
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < m; j++) {
          if ((b[i][j] ^ b[i][0] ^ b[0][j] ^ b[0][0]) !== 0) return '-1\n';
        }
      }
      // 枚举 r[0] = 0 / 1
      let best = Infinity;
      for (let r0 = 0; r0 < 2; r0++) {
        const r = new Array(n).fill(0);
        const c = new Array(m).fill(0);
        r[0] = r0;
        c[0] = b[0][0] ^ r[0];
        for (let j = 1; j < m; j++) c[j] = b[0][j] ^ r[0];
        for (let i = 1; i < n; i++) r[i] = b[i][0] ^ c[0];
        // 校验
        let ok = true;
        for (let i = 0; i < n && ok; i++) {
          for (let j = 0; j < m; j++) {
            if ((r[i] ^ c[j]) !== b[i][j]) { ok = false; break; }
          }
        }
        if (!ok) continue;
        best = Math.min(best, r.reduce((x, y) => x + y, 0) + c.reduce((x, y) => x + y, 0));
      }
      return (best === Infinity ? -1 : best) + '\n';
    },
    gen(rng, idx) {
      const n = idx < 3 ? 2 : ri(rng, 2, 6);
      const m = idx < 3 ? 2 : ri(rng, 2, 6);
      // 一半的用例构造可行解，一半随机（多为 -1）
      const feasible = idx % 2 === 0;
      const a = Array.from({ length: n }, () => Array(m).fill(0));
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) a[i][j] = ri(rng, 0, 1);
      if (feasible) {
        // 通过随机行列翻转得到一个合法矩阵
        const r = Array.from({ length: n }, () => ri(rng, 0, 1));
        const c = Array.from({ length: m }, () => ri(rng, 0, 1));
        for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) a[i][j] ^= r[i] ^ c[j];
      }
      return `${n} ${m}\n` + a.map((row) => row.join('')).join('\n') + '\n';
    },
  },

  // ============ 2. 环形取数 ============
  {
    slug: 'ring-pick',
    title: '圆桌上的蛋糕',
    difficulty: 220,
    tags: ['数组', '滑动窗口', '环形'],
    statement: `一张圆桌上摆了 $n$ 块蛋糕，第 $i$ 块的好吃度是 $a_i$（可能为负）。

小 A 想**连续**拿走 $k$ 块（必须挨在一起，可以跨越首尾相接的地方）。

请求出他能拿到的最大好吃度之和。`,
    inputFormat: `第一行两个整数 $n, k$。
第二行 $n$ 个整数 $a_1, a_2, \\dots, a_n$。`,
    outputFormat: `一行一个整数，表示最大和。`,
    hint: `把数组复制一份接到末尾，就变成了长度 $n$ 上的长度为 $k$ 的滑动窗口。`,
    samples: [
      { input: '5 3\n1 2 3 -10 8\n', output: '11\n', note: '取第 5、1、2 块：8+1+2=11（跨首尾相邻）' },
      { input: '3 2\n-5 -1 -9\n', output: '-6\n', note: '取第 1、2 块：-5 + (-1) = -6' },
    ],
    solve(text) {
      const t = text.trim().split('\n').filter(Boolean);
      const [n, k] = t[0].trim().split(/\s+/).map(Number);
      const a = t[1].trim().split(/\s+/).map(Number);
      const kk = Math.min(k, n);
      const d = a.concat(a.slice(0, kk - 1));
      let best = -Infinity;
      let cur = 0;
      for (let i = 0; i < d.length; i++) {
        cur += d[i];
        if (i >= kk) cur -= d[i - kk];
        if (i >= kk - 1) best = Math.max(best, cur);
      }
      return best + '\n';
    },
    gen(rng, idx) {
      const n = idx < 2 ? 5 : ri(rng, 3, 12);
      const k = ri(rng, 1, Math.max(1, n - 1));
      const a = Array.from({ length: n }, () => ri(rng, -20, 20));
      return `${n} ${k}\n${a.join(' ')}\n`;
    },
  },

  // ============ 3. 三进制天平 ============
  {
    slug: 'balance-weight',
    title: '天平称重',
    difficulty: 300,
    tags: ['数学', '三进制', '构造'],
    statement: `小 A 有一架天平（左盘、右盘）和一堆砝码，砝码重量依次是
$$1,\\ 3,\\ 9,\\ 27,\\ 81,\\ \\dots$$
也就是 $3^0, 3^1, 3^2, \\dots$，每个重量的砝码各有一个。

现在要称出重量为 $w$ 的物体。物体必须放在**左盘**，砝码可以放在**任意一边**（也可以不放）。

请求出最少需要用到**多少个砝码**。`,
    inputFormat: `一行一个整数 $w$（$1 \\le w \\le 10^9$）。`,
    outputFormat: `一行一个整数，表示最少砝码个数。`,
    hint: `砝码放两边，相当于允许用减法。这正是「平衡三进制」——
每一位可以取 $-1, 0, 1$。

从低位开始：余 $1$ 用一个砝码；余 $2$ 也用一个（等价于 $-1$ 并向前进位）。`,
    samples: [
      { input: '5\n', output: '3\n', note: '5 = 9 − 3 − 1，用了 9、3、1 三个砝码' },
      { input: '1\n', output: '1\n', note: '一个 1' },
    ],
    solve(text) {
      let w = Number(String(text).trim());
      let cnt = 0;
      while (w > 0) {
        const d = w % 3;
        if (d === 0) { w = Math.floor(w / 3); }
        else if (d === 1) { cnt++; w = Math.floor((w - 1) / 3); }
        else { cnt++; w = Math.floor((w + 1) / 3); }
      }
      return cnt + '\n';
    },
    gen(rng, idx) {
      const w = idx === 0 ? 1 : ri(rng, 1, idx < 3 ? 50 : 1e9);
      return w + '\n';
    },
  },

  // ============ 4. 蚂蚁过桥 ============
  {
    slug: 'ants-bridge',
    title: '桥上的蚂蚁',
    difficulty: 280,
    tags: ['思维', '物理', '结论题'],
    statement: `一座长度为 $L$ 的独木桥上站着 $n$ 只蚂蚁。第 $i$ 只蚂蚁在位置 $p_i$（$0 \\le p_i \\le L$），朝向 $d_i$：$0$ 表示面朝左，$1$ 表示面朝右。

所有蚂蚁同时以速度 $1$ 向前走。当两只蚂蚁迎面相遇时，它们会**同时掉头**继续走。蚂蚁走到桥的两端就会掉下去。

请求出：**最后一只蚂蚁离开桥**是在第几秒（多少时间单位之后）？`,
    inputFormat: `第一行两个整数 $L, n$。
接下来 $n$ 行，每行两个整数 $p_i, d_i$。`,
    outputFormat: `一行一个小数（保留两位）或整数，表示最后一只蚂蚁离开桥的时间。`,
    hint: `两只蚂蚁相遇掉头，和「互相穿过对方继续走」在**整体上完全等价**——因为蚂蚁看起来都一样。

所以答案就是每只蚂蚁单独走到自己那一侧端点所需时间的最大值。`,
    samples: [
      { input: '10 2\n3 1\n7 0\n', output: '7.00\n', note: '左边那只向右走到 10 要 7 秒' },
      { input: '10 1\n4 0\n', output: '4.00\n', note: '向左走 4 秒' },
    ],
    solve(text) {
      const t = text.trim().split('\n').filter(Boolean);
      const [L] = t[0].trim().split(/\s+/).map(Number);
      const n = Number(t[0].trim().split(/\s+/)[1]) || (t.length - 1);
      let best = 0;
      for (let i = 1; i <= n && i < t.length; i++) {
        const [p, d] = t[i].trim().split(/\s+/).map(Number);
        best = Math.max(best, d === 1 ? L - p : p);
      }
      return best.toFixed(2) + '\n';
    },
    gen(rng, idx) {
      const L = idx < 2 ? 10 : ri(rng, 10, 1000);
      const n = idx < 2 ? (idx === 0 ? 2 : 1) : ri(rng, 1, 20);
      const lines = [`${L} ${n}`];
      const used = new Set();
      for (let i = 0; i < n; i++) {
        let p = ri(rng, 0, L);
        let guard = 0;
        while (used.has(p) && guard++ < 50) p = ri(rng, 0, L);
        used.add(p);
        lines.push(`${p} ${ri(rng, 0, 1)}`);
      }
      return lines.join('\n') + '\n';
    },
  },

  // ============ 5. 纸带涂色 ============
  {
    slug: 'tape-paint',
    title: '纸带涂色',
    difficulty: 260,
    tags: ['贪心', '字符串', '观察'],
    statement: `有一条很长的纸带，上面写着 $01$ 串。

小 A 每次可以做一次操作：选定**一个连续的区间**，把区间里所有数字都涂成 $0$，或者都涂成 $1$。

现在他希望把整条纸带变成**全是 $0$**。

请求出最少需要操作几次。`,
    inputFormat: `一行一个 01 串 $s$（长度不超过 $10^5$）。`,
    outputFormat: `一行一个整数，表示最少操作次数。`,
    hint: `一次操作只能消灭「一段」连续的 1。

如果中间夹着 0，就必须分开涂——所以答案就是连续的 1 的段数。`,
    samples: [
      { input: '101\n', output: '2\n', note: '有两段 1' },
      { input: '0000\n', output: '0\n', note: '已经是全 0' },
      { input: '111\n', output: '1\n', note: '一整段' },
    ],
    solve(text) {
      const s = String(text).trim().split('\n')[0] || '';
      let cnt = 0;
      for (let i = 0; i < s.length; i++) {
        if (s[i] === '1' && (i === 0 || s[i - 1] === '0')) cnt++;
      }
      return cnt + '\n';
    },
    gen(rng, idx) {
      const len = idx === 0 ? 3 : ri(rng, 1, idx < 3 ? 8 : 40);
      let s = '';
      for (let i = 0; i < len; i++) s += ri(rng, 0, 1);
      if (idx === 1) s = '0'.repeat(Math.max(1, len));
      return s + '\n';
    },
  },
];

// ---------------------------------------------------------------- 生成测试点

function buildTests(p, count = 14) {
  const rng = makeRng(20261210 + p.slug.length * 977 + p.title.length);
  const tests = [];
  const seen = new Set();
  // 先放样例
  for (const s of p.samples) {
    const out = p.solve(s.input);
    tests.push({ input: s.input, output: out });
    seen.add(s.input.trim());
  }
  let guard = 0;
  while (tests.length < count && guard++ < count * 20) {
    const input = p.gen(rng, tests.length);
    const key = input.trim();
    if (seen.has(key)) continue;
    seen.add(key);
    tests.push({ input, output: p.solve(input) });
  }
  return tests;
}

// ---------------------------------------------------------------- 主流程

/**
 * 创建比赛赛题 + 比赛。
 * 幂等：已存在的题会更新内容，比赛存在则跳过。
 */
async function seed({ only = 'all' } = {}) {
  const results = [];
  const slugs = [];

  for (const p of PROBLEMS) {
    const tests = buildTests(p);
    const code = 'CT' + String(PROBLEMS.indexOf(p) + 1).padStart(3, '0');
    const slug = 'c' + p.slug;

    const exist = parseRows(await run(
      `SELECT slug FROM social.oj_problems WHERE slug = ${lit(slug)} LIMIT 1`,
    ))[0];

    if (exist) {
      await run(`UPDATE social.oj_problems SET
        title = ${lit(p.title)},
        difficulty = ${lit(String(p.difficulty))},
        statement = ${lit(p.statement)},
        input_format = ${lit(p.inputFormat)},
        output_format = ${lit(p.outputFormat)},
        samples = ${litJson(p.samples)},
        hint = ${lit(p.hint || '')},
        tags = ${litJson(p.tags)},
        tests = ${litJson(tests)},
        time_limit = 1000,
        memory_limit = 131072,
        visible = false,
        problem_type = 'contest'
        WHERE slug = ${lit(slug)}`);
    } else {
      await run(`INSERT INTO social.oj_problems
        (slug, title, difficulty, statement, input_format, output_format,
         samples, hint, tags, tests, time_limit, memory_limit, visible, created_by,
         code, series, seq, spj_source, spj_language, problem_type)
        VALUES (
          ${lit(slug)}, ${lit(p.title)}, ${lit(String(p.difficulty))},
          ${lit(p.statement)}, ${lit(p.inputFormat)}, ${lit(p.outputFormat)},
          ${litJson(p.samples)}, ${lit(p.hint || '')}, ${litJson(p.tags)}, ${litJson(tests)},
          1000, 131072, false, 'system',
          ${lit(code)}, 'hash', 0, NULL, NULL, 'contest'
        )`);
    }
    slugs.push(slug);
    results.push(`${p.title}（${tests.length} 组）`);
  }

  // 比赛：12/10 00:00 起，7 天（东八区）
  const startsAt = '2026-12-10T00:00:00+08:00';
  const endsAt = '2026-12-17T00:00:00+08:00';
  const contestSlug = 'warmup-2026-12';

  const cExist = parseRows(await run(
    `SELECT slug FROM social.oj_contests WHERE slug = ${lit(contestSlug)} LIMIT 1`,
  ))[0];

  if (cExist) {
    await run(`UPDATE social.oj_contests SET
      title = ${lit('思维热身赛')},
      starts_at = ${lit(startsAt)},
      ends_at = ${lit(endsAt)},
      problems = ${litJson(slugs)}
      WHERE slug = ${lit(contestSlug)}`);
  } else {
    await run(`INSERT INTO social.oj_contests (slug, title, starts_at, ends_at, problems, created_by)
      VALUES (${lit(contestSlug)}, ${lit('思维热身赛')},
        ${lit(startsAt)}, ${lit(endsAt)},
        ${litJson(slugs)}, 'bitbat')`);
  }

  return {
    ok: true,
    contest: contestSlug,
    problems: slugs,
    detail: results,
    startsAt,
    endsAt,
  };
}

module.exports = { seed, PROBLEMS };
