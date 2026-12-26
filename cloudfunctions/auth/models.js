// AI 模型清单（13 个，平铺展示，各算各的价）
// 显示名是给用户看的，model + effort 是实际调用的参数。
// 同一个真实模型可能出现在多行（不同 effort / 不同叫法），按行独立计价。
// effort: xhigh / high / medium / max 是思考强度；'none' = 关闭思考。
const MODELS = [
  // ---- GPT ----
  { id: 'gpt63astra', name: 'GPT 6.3 Astra', model: 'gpt-6.2-sol', effort: 'xhigh', cost: 150 },
  { id: 'gpt63sol',   name: 'GPT 6.3 Sol',   model: 'gpt-6.2-sol', effort: 'medium', cost: 100 },

  // ---- Claude ----
  { id: 'claudeopus56',   name: 'Claude Opus 5.6',   model: 'claude-sonnet-5.6', effort: 'high',   cost: 150 },
  { id: 'claudesonnet56', name: 'Claude Sonnet 5.6', model: 'claude-sonnet-5.6', effort: 'medium', cost: 100 },
  { id: 'claudehaiku56',  name: 'Claude Haiku 5.6',  model: 'claude-sonnet-5.6', effort: 'none',   cost: 40 },

  // ---- Gemini ----
  { id: 'gemini4neon', name: 'Gemini 4 Neon', model: 'gemini-4-neon', effort: 'medium', cost: 60 },

  // ---- Kimi ----
  { id: 'kimik32flash', name: 'Kimi K3.2 Flash', model: 'kimi-k3.2-flash', effort: 'high', cost: 30 },

  // ---- MiniMax ----
  { id: 'minimaxm4', name: 'MiniMax M4', model: 'minimax-m4', effort: 'high', cost: 30 },

  // ---- DeepSeek ----
  { id: 'dsflash',    name: 'DeepSeek V4.1 Flash',                  model: 'deepseek-v4.1-flash-1214',     effort: 'high', cost: 15 },
  { id: 'dsflasheco', name: 'DeepSeek V4.1 Flash (Economic Version)', model: 'deepseek-v4.1-flash-eco-1214', effort: 'high', cost: 10 },

  // ---- BitBatAI ----
  { id: 'bb25x',    name: 'BitBatAI 2.5 X',    model: 'deepseek-v4.1-flash-1214',     effort: 'max',  cost: 40 },
  { id: 'bb25pro',  name: 'BitBatAI 2.5 Pro',  model: 'deepseek-v4.1-flash-1214',     effort: 'high', cost: 20 },
  { id: 'bb25fast', name: 'BitBatAI 2.5 Fast', model: 'deepseek-v4.1-flash-eco-1214', effort: 'none', cost: 2 },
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
