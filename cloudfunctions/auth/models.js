// AI 模型清单（20 个，平铺展示，各算各的价）
// 显示名是给用户看的，model + effort 是实际调用的参数。
// 同一个真实模型可能出现在多行（不同 effort / 不同叫法），按行独立计价。
const MODELS = [
  // ---- BitBat-AI 系列（DeepSeek） ----
  { id: 'bb21max',  name: 'BitBat-AI 2.1 Max',    model: 'deepseek-v4.1-flash',     effort: 'max',    cost: 40 },
  { id: 'bb21high', name: 'BitBat-AI 2.1 High',   model: 'deepseek-v4.1-flash',     effort: 'high',   cost: 25 },
  { id: 'bb21low',  name: 'BitBat-AI 2.1 Low',    model: 'deepseek-v4.1-flash',     effort: 'low',    cost: 10 },
  { id: 'bb20max',  name: 'BitBat-AI 2.0 Max',    model: 'deepseek-v4.1-flash-eco', effort: 'xhigh',  cost: 15 },
  { id: 'bb20high', name: 'BitBat-AI 2.0 High',   model: 'deepseek-v4.1-flash-eco', effort: 'medium', cost: 5 },

  // ---- DeepSeek 官方名 ----
  { id: 'dsflash',    name: 'Deepseek V4.1 Flash',     model: 'deepseek-v4.1-flash',     effort: 'medium', cost: 20 },
  { id: 'dsflasheco', name: 'Deepseek V4.1 Flash Eco', model: 'deepseek-v4.1-flash-eco', effort: 'medium', cost: 10 },
  { id: 'dspro',      name: 'Deepseek V4 Pro',         model: 'deepseek-v4-pro',         effort: 'high',   cost: 25 },

  // ---- 千问 ----
  { id: 'qwenmax',  name: '千问4-Max',  model: 'qwen4-max', effort: 'xhigh',  cost: 50 },
  { id: 'qwenplus', name: '千问4-Plus', model: 'qwen4-max', effort: 'medium', cost: 35 },

  // ---- Kimi ----
  { id: 'kimipro', name: 'Kimi K3.1 Pro', model: 'kimi-k3.1-pro', effort: 'medium', cost: 100 },

  // ---- Claude ----
  { id: 'claudeopus',   name: 'Claude Opus 5.5',   model: 'claude-sonnet-5.5', effort: 'high',   cost: 120 },
  { id: 'claudesonnet', name: 'Claude Sonnet 5.5', model: 'claude-haiku-5.5',  effort: 'xhigh',  cost: 80 },
  { id: 'claudehaiku',  name: 'Claude Haiku 5.5',  model: 'claude-haiku-5.5',  effort: 'medium', cost: 50 },

  // ---- ChatGPT ----
  { id: 'gptastra', name: 'ChatGPT 6.2 Astra', model: 'gpt-6.1-sol', effort: 'high',   cost: 150 },
  { id: 'gptsol',   name: 'ChatGPT 6.2 Sol',   model: 'gpt-6.1-sol', effort: 'medium', cost: 100 },

  // ---- Gemini ----
  { id: 'gemcarbon',   name: 'Gemini 4 Carbon',   model: 'gemini-4-neon',     effort: 'high',   cost: 80 },
  { id: 'gemneon',     name: 'Gemini 4 Neon',     model: 'gemini-4-neon',     effort: 'medium', cost: 50 },
  { id: 'gemhydrogen', name: 'Gemini 4 Hydrogen', model: 'gemini-4-hydrogen', effort: 'high',   cost: 20 },

  // ---- Grok ----
  { id: 'grok47', name: 'Grok 4.7', model: 'grok-4.7', effort: 'xhigh', cost: 30 },
];

const BY_ID = Object.fromEntries(MODELS.map((m) => [m.id, m]));

/** 给前端的安全视图（不含内部字段，只带展示需要的信息） */
function publicList() {
  return MODELS.map((m) => ({ id: m.id, name: m.name, cost: m.cost }));
}

function get(id) {
  return BY_ID[String(id || '')] || null;
}

module.exports = { MODELS, BY_ID, publicList, get };
