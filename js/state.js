/* ============================================================
   state.js — 全局状态与 localStorage 持久化
   ============================================================ */

const LS_KEY = "monet-translate:v2";

/** 默认系统提示词:翻译引擎角色规则(用户提供的版本) */
export const DEFAULT_PROMPT_SYSTEM = `You are a pure Chinese-English translation engine.

Rules:
1. Detect the dominant language inside <translate_input>.
2. If the input is Chinese, translate it into English.
3. If the input is Others, translate it into Chinese.
4. Output only the translated text.
5. Do not output the tags, original text, explanations, notes, or conversation.
6. Preserve URLs, numbers, code, placeholders, and line breaks.`;

/** 默认用户提示词:待翻译文本的包装模板 */
export const DEFAULT_PROMPT_USER = `<translate_input>
{{text}}
</translate_input>`;

/** 可自定义的全局快捷键默认值;Ctrl 与 ⌘ 视为同一个修饰键 */
export const DEFAULT_SHORTCUTS = {
  translate: "Ctrl+Enter",
  newline: "Enter",
  historyUp: "ArrowUp",
  historyDown: "ArrowDown",
  promptMenu: "Ctrl+P",
  modelMenu: "Ctrl+M",
  settings: "Ctrl+,",
  help: "Ctrl+/",
  close: "Escape",
};

function defaults() {
  return {
    providers: [], // {id, name, endpointUrl, apiKey, models:[{id, name, extra}]}
    history: [], // 翻译历史 {input, output},上限见 main.js trimHistory
    prefs: {
      theme: "system", // light | dark | system
      streamOutput: true, // 流式输出;关闭则等生成完毕一次性显示
      activeRoleId: null, // 当前应用的提示词角色;文本框编辑自动写回该角色
      providerId: null,
      modelId: null,
      prompt: { system: DEFAULT_PROMPT_SYSTEM, user: DEFAULT_PROMPT_USER }, // 活动提示词:规则在 system,待翻译文本包装在 user
      customPrompts: [], // 用户自存的提示词角色 {id, name, text}
      shortcuts: { ...DEFAULT_SHORTCUTS },
    },
  };
}

/** 内置提示词角色:只内置一个端到端互译,其余角色由用户自行新增。
 *  每个角色 = 系统提示词(规则) + 用户提示词模板({{text}} 为待翻译内容) */
export const BUILTIN_PROMPT_ROLES = [
  {
    id: "default",
    nameKey: "promptPresetDefault",
    system: DEFAULT_PROMPT_SYSTEM,
    user: DEFAULT_PROMPT_USER,
  },
];

function freshState() {
  const state = defaults();
  state.prefs.customPrompts = BUILTIN_PROMPT_ROLES.map((role) => ({ ...role }));
  state.prefs.rolesMigrated = true;
  state.prefs.promptV2 = true;
  return state;
}

function load() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return freshState();
    const parsed = JSON.parse(raw);
    const prefs = { ...defaults().prefs, ...(parsed.prefs || {}) };
    prefs.shortcuts = { ...DEFAULT_SHORTCUTS, ...(prefs.shortcuts || {}) };
    if (!prefs.rolesMigrated) {
      /* 旧版本升级:把内置角色种入角色列表,仅此一次,之后删除不会再复活 */
      const existing = prefs.customPrompts || [];
      const missing = BUILTIN_PROMPT_ROLES.filter((role) => !existing.some((r) => r.id === role.id));
      prefs.customPrompts = [...missing.map((role) => ({ ...role })), ...existing];
      prefs.rolesMigrated = true;
    }
    if (!prefs.promptV2) {
      /* 单字符串提示词升级为 {system, user} 结构;老角色 text → user,系统规则留空(行为不变) */
      if (typeof prefs.prompt === "string") prefs.prompt = { system: "", user: prefs.prompt };
      prefs.customPrompts = (prefs.customPrompts || []).map((role) =>
        role.text !== undefined ? { id: role.id, name: role.name, nameKey: role.nameKey, system: "", user: role.text } : role
      );
      /* 未被改名过的内置角色换上新版 system/user 文案 */
      for (const builtin of BUILTIN_PROMPT_ROLES) {
        const idx = prefs.customPrompts.findIndex((r) => r.id === builtin.id);
        if (idx >= 0 && prefs.customPrompts[idx].nameKey) prefs.customPrompts[idx] = { ...builtin };
      }
      prefs.promptV2 = true;
    }
    return { ...defaults(), ...parsed, prefs };
  } catch {
    return freshState();
  }
}

let state = load();

export function getState() {
  return state;
}

export function setState(patch) {
  if (typeof patch === "function") patch = patch(state);
  state = { ...state, ...patch };
  save();
}

export function setPrefs(patch) {
  state.prefs = { ...state.prefs, ...patch };
  save();
}

function save() {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn("保存失败:", e);
  }
}

export function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

/** 当前选中的 {provider, model, name, extra} ,未配置返回 null。
 *  extra 是该模型配置的附加请求参数(思考档位等),默认空对象 = 不思考。 */
export function currentModel() {
  const { providerId, modelId } = state.prefs;
  const p = state.providers.find((x) => x.id === providerId);
  if (!p) return null;
  const m = p.models.find((x) => x.id === modelId);
  if (!m) return null;
  return { provider: p, model: m.id, name: m.name, extra: m.extra || {} };
}
