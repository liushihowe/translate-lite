/* ============================================================
   main.js — 入口:事件绑定与翻译流程编排
   ============================================================ */

import { chatCompletion } from "./api.js";
import { t, applyTranslations } from "./i18n.js";
import {
  getState,
  setState,
  setPrefs,
  currentModel,
  uid,
  DEFAULT_SHORTCUTS,
} from "./state.js";
import {
  renderModelMenu,
  renderRoleMenu,
  renderProviderList,
  openProviderForm,
  addModelRow,
  collectProviderForm,
  applyProviderPreset,
  PROVIDER_PRESETS,
  renderPromptRoles,
  renderShortcutsList,
  SHORTCUT_ACTIONS,
  dialogStatus,
} from "./ui.js";

const $ = (id) => document.getElementById(id);

const sourceEl = $("source");
const resultEl = $("result");
const sourceReasoningEl = $("source-reasoning");
const sourceReasoningBodyEl = $("source-reasoning-body");
const reasoningEl = $("reasoning");
const reasoningBodyEl = $("reasoning-body");
const metaEl = $("result-meta");
const sourceMetaEl = $("source-meta");
const countEl = $("char-count");
const translateBtn = $("btn-translate");
const reverseBtn = $("btn-translate-reverse");
const modelBtn = $("model-btn");
const modelNameEl = $("model-name");
const modelMenuEl = $("model-menu");
const roleBtn = $("role-btn");
const roleNameEl = $("role-name");
const roleMenuEl = $("role-menu");
const settingsEl = $("settings");
const aboutEl = $("about");
const shortcutsEl = $("shortcuts");
const providerFormEl = $("provider-form");
const providerListEl = $("provider-list");
const promptSystemEl = $("prompt-system");
const promptUserEl = $("prompt-user");

let controller = null;
let activeFromRight = false;

init();

function init() {
  applyTranslations();
  refreshModelButton();
  refreshRoleButton();
  promptSystemEl.value = getState().prefs.prompt.system;
  promptUserEl.value = getState().prefs.prompt.user;
  $("stream-toggle").checked = getState().prefs.streamOutput;
  updateCount();
  refreshTranslateHint();
  bindEvents();
}

function bindEvents() {
  translateBtn.addEventListener("click", () => doTranslate(false));
  reverseBtn.addEventListener("click", () => doTranslate(true));
  sourceEl.addEventListener("input", () => {
    updateCount();
    paneStatus(sourceMetaEl, "");
    sourceReasoningEl.hidden = true;
    historyIndex = null;
  });
  resultEl.addEventListener("input", () => {
    paneStatus(metaEl, "");
    reasoningEl.hidden = true;
    historyIndex = null;
  });

  $("btn-clear").addEventListener("click", () => {
    sourceEl.value = "";
    updateCount();
    paneStatus(sourceMetaEl, "");
    sourceReasoningEl.hidden = true;
    sourceEl.focus();
  });
  $("btn-clear-result").addEventListener("click", () => {
    resultEl.value = "";
    paneStatus(metaEl, "");
    reasoningEl.hidden = true;
    resultEl.focus();
  });

  $("btn-copy-source").addEventListener("click", () => copyText(sourceEl.value, sourceMetaEl));
  $("btn-copy").addEventListener("click", () => copyText(resultEl.value, metaEl));

  /* ----- 全局快捷键 (可自定义,快捷键面板里点击键位录制) ----- */
  let recordingAction = null;

  function comboFromEvent(e) {
    const parts = [];
    if (e.ctrlKey || e.metaKey) parts.push("Ctrl");
    if (e.shiftKey) parts.push("Shift");
    if (e.altKey) parts.push("Alt");
    parts.push(e.key.length === 1 ? e.key.toUpperCase() : e.key);
    return parts.join("+");
  }

  function shortcutOwner(combo, exceptAction) {
    for (const action of SHORTCUT_ACTIONS) {
      if (action.id === exceptAction) continue;
      if (getState().prefs.shortcuts[action.id] === combo) return t(action.labelKey);
    }
    return null;
  }

  function stopRecording() {
    recordingAction = null;
    renderShortcutsList($("shortcut-list"));
  }

  function openShortcuts() {
    renderShortcutsList($("shortcut-list"));
    dialogStatus(shortcutsEl, "");
    shortcutsEl.showModal();
  }

  document.addEventListener("keydown", (e) => {
    if (recordingAction) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") return stopRecording();
      if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return; // 只按了修饰键,等主键
      /* 单一规则:带修饰键,或方向/功能/Enter 等非输入字符键 */
      const printable = e.key.length === 1 || e.key === "Space" || e.key === "Backspace";
      if (!e.ctrlKey && !e.metaKey && !e.altKey && printable) {
        dialogStatus(shortcutsEl, t("scNeedModifier"), "error");
        return stopRecording();
      }
      const combo = comboFromEvent(e);
      const owner = shortcutOwner(combo, recordingAction);
      if (owner) {
        dialogStatus(shortcutsEl, t("scConflict", { name: owner }), "error");
        return stopRecording();
      }
      setPrefs({ shortcuts: { ...getState().prefs.shortcuts, [recordingAction]: combo } });
      stopRecording();
      refreshTranslateHint();
      return;
    }

    if (e.key === "Escape" && (providerFormEl.open || settingsEl.open || aboutEl.open || shortcutsEl.open || !modelMenuEl.hidden || !roleMenuEl.hidden)) {
      /* 拦截原生 Esc 关闭,让"关闭"键位也可自定义 */
      e.preventDefault();
      if (comboFromEvent(e) === getState().prefs.shortcuts.close) closeTopmostOverlay();
      return;
    }
    const combo = comboFromEvent(e);
    const { shortcuts } = getState().prefs;
    const inPane = document.activeElement === sourceEl || document.activeElement === resultEl;

    /* 历史回溯:绑定裸 ↑/↓ 时保持 readline 规则(光标先在行间移动),改键后直接回溯 */
    if (inPane && combo === shortcuts.historyUp) {
      if (handleHistoryKey(e, true, combo === "ArrowUp")) e.preventDefault();
      return;
    }
    if (inPane && combo === shortcuts.historyDown) {
      if (handleHistoryKey(e, false, combo === "ArrowDown")) e.preventDefault();
      return;
    }

    /* 文本框内无修饰键的输入字符不劫持,正常打字 */
    if (inPane && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key.length === 1 || e.key === "Backspace")) return;

    /* 换行/翻译改键后,未匹配任何动作的 Enter 不再原生换行 */
    if (inPane && e.key === "Enter" && !Object.values(shortcuts).includes(combo)) {
      e.preventDefault();
      return;
    }

    if (combo === shortcuts.translate) {
      e.preventDefault();
      doTranslate(document.activeElement === resultEl);
    } else if (inPane && combo === shortcuts.newline && shortcuts.newline !== "Enter") {
      e.preventDefault();
      insertNewline(document.activeElement);
    } else if (combo === shortcuts.modelMenu) {
      e.preventDefault();
      toggleModelMenu(modelMenuEl.hidden);
    } else if (combo === shortcuts.promptMenu) {
      e.preventDefault();
      toggleRoleMenu(roleMenuEl.hidden);
    } else if (combo === shortcuts.settings) {
      e.preventDefault();
      openSettings();
    } else if (combo === shortcuts.help) {
      e.preventDefault();
      openShortcuts();
    } else if (combo === shortcuts.close) {
      e.preventDefault();
      closeTopmostOverlay();
    }
  });

  shortcutsEl.addEventListener("click", (e) => {
    const editBtn = e.target.closest("[data-shortcut-edit]");
    if (editBtn) {
      for (const el of shortcutsEl.querySelectorAll(".shortcut-key.recording")) el.classList.remove("recording");
      recordingAction = editBtn.dataset.shortcutEdit;
      const btn = shortcutsEl.querySelector(`[data-shortcut-edit="${recordingAction}"]`);
      btn.classList.add("recording");
      btn.textContent = t("scRecording");
    } else if (recordingAction) {
      stopRecording(); // 点到面板空白处取消录制
    }
  });

  $("open-shortcuts").addEventListener("click", openShortcuts);
  $("close-shortcuts").addEventListener("click", () => shortcutsEl.close());
  closeOnBackdropClick(shortcutsEl);

  /* ----- 模型菜单 ----- */
  modelBtn.addEventListener("click", () => toggleModelMenu(modelMenuEl.hidden));
  document.addEventListener("click", (e) => {
    if (
      !modelMenuEl.hidden &&
      !modelMenuEl.contains(e.target) &&
      !modelBtn.contains(e.target)
    ) {
      toggleModelMenu(false);
    }
  });
  modelMenuEl.addEventListener("click", (e) => {
    const item = e.target.closest(".menu-item[data-model]");
    if (!item) return;
    setPrefs({ providerId: item.dataset.pid, modelId: item.dataset.model });
    refreshModelButton();
    toggleModelMenu(false);
  });

  /* ----- 提示词角色菜单 ----- */
  roleBtn.addEventListener("click", () => toggleRoleMenu(roleMenuEl.hidden));
  document.addEventListener("click", (e) => {
    if (!roleMenuEl.hidden && !roleMenuEl.contains(e.target) && !roleBtn.contains(e.target)) {
      toggleRoleMenu(false);
    }
  });
  roleMenuEl.addEventListener("click", (e) => {
    const item = e.target.closest(".menu-item[data-role]");
    if (!item) return;
    const role = findRole(item.dataset.role);
    if (role) applyPromptRole(role);
    toggleRoleMenu(false);
  });

  /* ----- 设置面板 ----- */
  $("open-settings").addEventListener("click", openSettings);
  $("close-settings").addEventListener("click", () => settingsEl.close());
  closeOnBackdropClick(settingsEl);

  /* ----- 流式输出开关 ----- */
  $("stream-toggle").addEventListener("change", (e) => setPrefs({ streamOutput: e.target.checked }));

  /* ----- 关于 ----- */
  $("open-about").addEventListener("click", () => aboutEl.showModal());
  $("close-about").addEventListener("click", () => aboutEl.close());
  closeOnBackdropClick(aboutEl);

  promptSystemEl.addEventListener("change", promptInputToState);
  promptUserEl.addEventListener("change", promptInputToState);

  /* ----- 提示词角色:应用 / 编辑 / 删除 ----- */
  const promptRolesEl = $("prompt-roles");
  const findRole = (id) => getState().prefs.customPrompts.find((r) => r.id === id);
  const roleDisplayName = (role) => (role.nameKey ? t(role.nameKey) : role.name);

  $("prompt-save-as").addEventListener("click", () => {
    const user = promptUserEl.value.trim();
    if (!user) return dialogStatus(settingsEl, t("promptEmpty"), "error");
    const fallback = `${t("promptPresetCustom")} ${getState().prefs.customPrompts.length + 1}`;
    const name = prompt(t("promptNamePrompt"), fallback);
    if (!name || !name.trim()) return;
    const role = { id: uid(), name: name.trim(), system: promptSystemEl.value, user };
    setPrefs({ customPrompts: [...getState().prefs.customPrompts, role], activeRoleId: role.id });
    renderPromptRoles(promptRolesEl);
    refreshRoleButton();
    dialogStatus(settingsEl, t("saved"), "ok");
  });

  promptRolesEl.addEventListener("click", (e) => {
    const applyBtn = e.target.closest("[data-prompt-role]");
    if (applyBtn) {
      const role = findRole(applyBtn.dataset.promptRole);
      if (role) applyPromptRole(role);
    }
  });

  /* 共用的"重命名 / 删除"都作用于当前激活角色 */
  $("prompt-rename").addEventListener("click", () => {
    const role = findRole(getState().prefs.activeRoleId);
    if (!role) return dialogStatus(settingsEl, t("noActiveRole"), "error");
    const capsule = promptRolesEl.querySelector(`[data-prompt-role="${role.id}"]`);
    if (capsule) startRoleRename(capsule, role);
  });

  $("prompt-delete").addEventListener("click", () => {
    const role = findRole(getState().prefs.activeRoleId);
    if (!role) return dialogStatus(settingsEl, t("noActiveRole"), "error");
    if (confirm(t("deleteRoleConfirm", { name: roleDisplayName(role) }))) {
      setPrefs({
        customPrompts: getState().prefs.customPrompts.filter((r) => r.id !== role.id),
        activeRoleId: null,
      });
      renderPromptRoles(promptRolesEl);
      refreshRoleButton();
      dialogStatus(settingsEl, t("deleted"), "info");
    }
  });

  /* 重命名: 激活胶囊原位变输入框,Enter 提交 / Esc 取消 */
  function startRoleRename(capsuleBtn, role) {
    const input = document.createElement("input");
    input.type = "text";
    input.className = "role-rename";
    input.value = roleDisplayName(role);
    capsuleBtn.replaceWith(input);
    input.focus();
    input.select();

    let cancelled = false;
    input.addEventListener("keydown", (e) => {
      e.stopPropagation(); // 重命名输入期间不响应全局快捷键与 Esc 关闭
      if (e.key === "Enter") {
        e.preventDefault();
        input.blur();
      } else if (e.key === "Escape") {
        cancelled = true;
        input.blur();
      }
    });
    input.addEventListener("blur", () => {
      const name = input.value.trim();
      if (!cancelled && name && name !== roleDisplayName(role)) {
        setPrefs({
          customPrompts: getState().prefs.customPrompts.map((r) =>
            r.id === role.id ? { ...r, name, nameKey: undefined } : r
          ),
        });
        refreshRoleButton();
      }
      renderPromptRoles(promptRolesEl);
    });
  }

  /* ----- 提供商 CRUD ----- */
  $("add-provider").addEventListener("click", () => openProviderForm(providerFormEl));
  $("pf-add-model").addEventListener("click", () => addModelRow($("pf-models")));
  providerFormEl.addEventListener("click", (e) => {
    const presetBtn = e.target.closest("[data-preset]");
    if (!presetBtn) return;
    const preset = PROVIDER_PRESETS[presetBtn.dataset.preset];
    applyProviderPreset(providerFormEl, preset);
    const useRelay = presetBtn.dataset.preset === "tencent";
    $("pf-relay-row").hidden = !useRelay;
    $("pf-relay").value = "";
  });
  /* 腾讯预设专属:填了中继域名就用中继地址,清空则回退直连 */
  $("pf-relay").addEventListener("input", () => {
    const host = $("pf-relay").value.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    $("pf-url").value = host
      ? `https://${host}/v1/chat/completions`
      : PROVIDER_PRESETS.tencent.endpointUrl;
  });
  $("pf-models").addEventListener("click", (e) => {
    if (e.target.closest("[data-remove-model]")) e.target.closest(".model-row").remove();
  });
  providerListEl.addEventListener("click", (e) => {
    const editBtn = e.target.closest("[data-edit]");
    const delBtn = e.target.closest("[data-del]");
    if (editBtn) {
      const p = getState().providers.find((x) => x.id === editBtn.dataset.edit);
      if (p) openProviderForm(providerFormEl, p);
    } else if (delBtn) {
      const p = getState().providers.find((x) => x.id === delBtn.dataset.del);
      if (p && confirm(t("deleteConfirm", { name: p.name }))) {
        setState((s) => ({ providers: s.providers.filter((x) => x.id !== p.id) }));
        if (getState().prefs.providerId === p.id) setPrefs({ providerId: null, modelId: null });
        renderProviderList(providerListEl);
        refreshModelButton();
        dialogStatus(settingsEl, t("deleted"), "info");
      }
    }
  });

  /* ----- 提供商表单:关闭即自动保存;× 为不保存放弃 ----- */
  let formBackdropDown = false;
  providerFormEl.addEventListener("mousedown", (e) => {
    formBackdropDown = e.target === providerFormEl;
  });
  providerFormEl.addEventListener("mouseup", (e) => {
    if (formBackdropDown && e.target === providerFormEl) attemptSaveProviderForm();
  });
  $("close-provider").addEventListener("click", () => providerFormEl.close());
  $("pf-key-visible").addEventListener("change", (e) => {
    $("pf-key").type = e.target.checked ? "text" : "password";
  });

  /* ----- 配置导入 / 导出 ----- */
  $("export-config").addEventListener("click", () => {
    const { providers, prefs } = getState();
    const config = { app: "translate-lite", version: 1, providers, prompt: prefs.prompt, customPrompts: prefs.customPrompts, shortcuts: prefs.shortcuts, history: getState().history };
    const url = URL.createObjectURL(new Blob([JSON.stringify(config, null, 2)], { type: "application/json" }));
    Object.assign(document.createElement("a"), { href: url, download: "translate-config.json" }).click();
    URL.revokeObjectURL(url);
    dialogStatus(settingsEl, t("exported"), "ok");
  });

  $("import-config").addEventListener("click", () => $("import-file").click());
  $("import-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = ""; // 清空以允许重复选择同一文件
    if (!file) return;

    let config;
    try {
      config = JSON.parse(await file.text());
    } catch {
      return dialogStatus(settingsEl, t("importInvalid"), "error");
    }
    const valid = Array.isArray(config.providers)
      && config.providers.every((p) => p.name && p.endpointUrl && p.apiKey && Array.isArray(p.models));
    if (!valid) return dialogStatus(settingsEl, t("importInvalid"), "error");
    if (!confirm(t("importConfirm"))) return;

    setState({ providers: config.providers });
    if (typeof config.prompt === "string") {
      setPrefs({ prompt: { system: "", user: config.prompt } }); // 旧版单字符串文件
    } else if (config.prompt && typeof config.prompt.user === "string") {
      setPrefs({ prompt: { system: config.prompt.system || "", user: config.prompt.user } });
    }
    if (Array.isArray(config.customPrompts)) {
      const roles = config.customPrompts.filter((role) => typeof role.user === "string");
      setPrefs({ customPrompts: roles, activeRoleId: null });
    }
    if (config.shortcuts && typeof config.shortcuts === "object") {
      setPrefs({ shortcuts: { ...DEFAULT_SHORTCUTS, ...config.shortcuts } });
      refreshTranslateHint();
    }
    if (Array.isArray(config.history)) {
      const entries = config.history.filter((entry) => typeof entry.input === "string" && typeof entry.output === "string");
      setState({ history: trimHistory(entries) });
    }
    if (config.providers.length && !currentModel()) {
      // 原选中模型已不在,自动选第一个,让新设备开箱即用
      setPrefs({ providerId: config.providers[0].id, modelId: config.providers[0].models[0]?.id ?? null });
    }
    promptSystemEl.value = getState().prefs.prompt.system;
    promptUserEl.value = getState().prefs.prompt.user;
    renderPromptRoles($("prompt-roles"));
    renderProviderList(providerListEl);
    refreshModelButton();
    refreshRoleButton();
    dialogStatus(settingsEl, t("imported", { count: config.providers.length }), "ok");
  });

  /* ----- 主题 ----- */
  $("theme-toggle").addEventListener("click", () => {
    const root = document.documentElement;
    const dark = root.dataset.theme === "dark";
    root.dataset.theme = dark ? "light" : "dark";
    setPrefs({ theme: dark ? "light" : "dark" });
  });
}

async function copyText(text, metaEl) {
  if (!text) return paneStatus(metaEl, t("noContent"), "error");
  try {
    await navigator.clipboard.writeText(text);
    paneStatus(metaEl, t("copied"), "ok");
  } catch {
    paneStatus(metaEl, t("copyFailed"), "error");
  }
}

/** 在光标处插入换行;手动派发 input 事件以刷新字数等监听 */
function insertNewline(el) {
  const start = el.selectionStart;
  el.value = el.value.slice(0, start) + "\n" + el.value.slice(el.selectionEnd);
  el.selectionStart = el.selectionEnd = start + 1;
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

/** 关闭最上层浮层:提供商表单 > 设置/关于/快捷键,最后收模型/角色菜单 */
function closeTopmostOverlay() {
  if (providerFormEl.open) return attemptSaveProviderForm();
  for (const dialog of [settingsEl, aboutEl, shortcutsEl]) {
    if (dialog.open) return dialog.close();
  }
  if (!modelMenuEl.hidden) toggleModelMenu(false);
  if (!roleMenuEl.hidden) toggleRoleMenu(false);
}

/** 提供商表单自动保存:校验通过则入库并关闭,失败留在表单内显示错误 */
function attemptSaveProviderForm() {
  const data = collectProviderForm(providerFormEl);
  if (!data) return;
  setState((s) => ({
    providers: s.providers.some((p) => p.id === data.id)
      ? s.providers.map((p) => (p.id === data.id ? data : p))
      : [...s.providers, data],
  }));
  providerFormEl.close();
  renderProviderList(providerListEl);
  refreshModelButton();
  dialogStatus(settingsEl, t("saved"), "ok");
}

/* ================= 翻译历史 ================= */

const HISTORY_MAX_ENTRIES = 100;
const HISTORY_MAX_BYTES = 512 * 1024;

/** 历史上限:最多 100 条且序列化总量 ≤ 512KB,超出从最旧丢弃 */
function trimHistory(history) {
  let trimmed = history.slice(-HISTORY_MAX_ENTRIES);
  while (trimmed.length > 1 && JSON.stringify(trimmed).length > HISTORY_MAX_BYTES) {
    trimmed.shift();
  }
  return trimmed;
}

function pushHistory(entry) {
  setState((s) => ({ history: trimHistory([...s.history, entry]) }));
}

/* ↑/↓ 回溯输入:完全对称的 readline 规则 —— 光标不在首行时 ↑ 只在行间上移,
   到首行才回溯上一条;光标不在末行时 ↓ 只在行间下移,到末行才前进下一条。
   软换行的长文本没有真实换行符,任何位置都算首行。手动编辑即退出回溯态 */
let historyIndex = null;
let historyDraft = null;

function handleHistoryKey(e, isUp, caretMovesLines) {
  const { history } = getState();
  if (!history.length) return false;
  const inputEl = document.activeElement === resultEl ? resultEl : sourceEl;
  const outputEl = inputEl === sourceEl ? resultEl : sourceEl;

  const atFirstLine = !inputEl.value.slice(0, inputEl.selectionStart).includes("\n");
  const atLastLine = !inputEl.value.slice(inputEl.selectionEnd).includes("\n");

  if (isUp) {
    if (caretMovesLines && !atFirstLine) return false; // 行间上移,交给浏览器默认光标移动
    if (historyIndex === null) {
      historyDraft = { input: inputEl.value, output: outputEl.value };
      historyIndex = history.length - 1;
    } else {
      historyIndex = Math.max(0, historyIndex - 1);
    }
  } else {
    if (caretMovesLines && !atLastLine) return false; // 行间下移,交给浏览器默认光标移动
    if (historyIndex === null) return false;
    historyIndex += 1;
    if (historyIndex >= history.length) {
      historyIndex = null;
      inputEl.value = historyDraft.input;
      outputEl.value = historyDraft.output;
      historyDraft = null;
      const end = inputEl.value.length;
      inputEl.setSelectionRange(end, end); // 回到草稿续写:光标停末尾
      inputEl.scrollTop = inputEl.scrollHeight;
      updateCount();
      return true;
    }
  }

  const entry = history[historyIndex];
  inputEl.value = entry.input;
  outputEl.value = entry.output;
  if (isUp) {
    inputEl.setSelectionRange(0, 0); // 向上回溯:光标停在第一行行首
    inputEl.scrollTop = 0;
  } else {
    const end = inputEl.value.length;
    inputEl.setSelectionRange(end, end); // 向下前进:光标停在最后一行末尾
    inputEl.scrollTop = inputEl.scrollHeight;
  }
  updateCount();
  paneStatus(sourceMetaEl, "");
  paneStatus(metaEl, "");
  sourceReasoningEl.hidden = true;
  reasoningEl.hidden = true;
  return true;
}

/* ================= 翻译流程 ================= */

async function doTranslate(fromRight) {
  if (controller) {
    if (activeFromRight === fromRight) controller.abort();
    return;
  }

  const inputEl = fromRight ? resultEl : sourceEl;
  const outputEl = fromRight ? sourceEl : resultEl;
  const outputMetaEl = fromRight ? sourceMetaEl : metaEl;
  const inputMetaEl = fromRight ? metaEl : sourceMetaEl;
  const outputReasoningEl = fromRight ? sourceReasoningEl : reasoningEl;
  const outputReasoningBodyEl = fromRight ? sourceReasoningBodyEl : reasoningBodyEl;
  const inputReasoningEl = fromRight ? reasoningEl : sourceReasoningEl;
  const text = inputEl.value.trim();
  if (!text) {
    paneStatus(inputMetaEl, t("inputRequired"), "error");
    inputEl.focus();
    return;
  }

  const cur = currentModel();
  if (!cur) {
    paneStatus(inputMetaEl, t("configureModel"), "error");
    openSettings();
    return;
  }

  const request = new AbortController();
  controller = request;
  activeFromRight = fromRight;
  historyIndex = null;
  setTranslating(true, fromRight);
  outputEl.readOnly = true;
  paneStatus(outputMetaEl, "");
  inputReasoningEl.hidden = true;
  outputReasoningEl.hidden = true;
  outputReasoningEl.open = true;
  outputReasoningBodyEl.textContent = "";
  /* 点击翻译即清空对侧旧译文,等待期间不再显示过期结果 */
  outputEl.value = "";
  if (fromRight) updateCount();

  /* 活动提示词:角色规则走 system,待翻译文本包装进 user */
  const activePrompt = getState().prefs.prompt;
  const system = activePrompt?.system || "";
  const userTemplate = activePrompt?.user || "";
  const user = userTemplate.includes("{{text}}")
    ? userTemplate.replaceAll("{{text}}", text)
    : `${userTemplate}\n\n${text}`;

  const t0 = performance.now();
  let acc = "";

  try {
    await chatCompletion({
      endpointUrl: cur.provider.endpointUrl,
      apiKey: cur.provider.apiKey,
      model: cur.model,
      extra: cur.extra, // 模型级附加参数(思考档位等),未配置则为空
      stream: getState().prefs.streamOutput,
      system,
      user,
      signal: request.signal,
      onDelta: (d) => {
        acc += d;
        outputEl.value = acc;
        if (fromRight) updateCount();
      },
      onReasoning: (r) => {
        outputReasoningEl.hidden = false;
        outputReasoningBodyEl.textContent += r;
      },
    });

    outputReasoningEl.open = false;
    paneStatus(
      outputMetaEl,
      acc ? t("modelTime", { model: cur.name, time: Math.round(performance.now() - t0) }) : t("noResponse"),
      acc ? "info" : "error"
    );
    if (acc) pushHistory({ input: text, output: acc });
  } catch (e) {
    if (e.name === "AbortError") {
      paneStatus(outputMetaEl, t("stopped"));
    } else {
      outputReasoningEl.hidden = true;
      /* 完整错误写入编辑栏脚注行,常驻可读、可选中复制 */
      paneStatus(outputMetaEl, `${t("requestFailed")}: ${e.message}`, "error");
    }
  } finally {
    outputEl.readOnly = false;
    controller = null;
    setTranslating(false, fromRight);
  }
}

function setTranslating(on, fromRight) {
  for (const [button, label, isRight] of [
    [translateBtn, "translateRight", false],
    [reverseBtn, "translateLeft", true],
  ]) {
    const active = on && isRight === fromRight;
    button.disabled = on && !active;
    button.classList.toggle("loading", active);
    button.querySelector(".btn-label").textContent = t(active ? "stop" : label);
    button.querySelector("kbd").style.display = active ? "none" : "";
  }
}

/* ================= 杂项 UI ================= */

function toggleModelMenu(show) {
  if (show) {
    renderModelMenu(modelMenuEl);
    const r = modelBtn.getBoundingClientRect();
    modelMenuEl.style.left = `${Math.max(8, r.left)}px`;
    modelMenuEl.style.top = `${r.bottom + 8}px`;
    modelMenuEl.hidden = false;
    roleMenuEl.hidden = true; // 两个菜单互斥
  } else {
    modelMenuEl.hidden = true;
  }
}

function toggleRoleMenu(show) {
  if (show) {
    renderRoleMenu(roleMenuEl);
    const r = roleBtn.getBoundingClientRect();
    roleMenuEl.hidden = false;
    roleMenuEl.style.top = `${r.bottom + 8}px`;
    const maxLeft = document.documentElement.clientWidth - roleMenuEl.offsetWidth - 8;
    roleMenuEl.style.left = `${Math.max(8, Math.min(r.left, maxLeft))}px`;
    modelMenuEl.hidden = true; // 两个菜单互斥
  } else {
    roleMenuEl.hidden = true;
  }
}

/** 应用提示词角色:激活并同步双栏文本框(设置面板与工具栏菜单共用) */
function applyPromptRole(role) {
  setPrefs({ activeRoleId: role.id });
  promptSystemEl.value = role.system || "";
  promptUserEl.value = role.user;
  promptInputToState();
  renderPromptRoles($("prompt-roles"));
  refreshRoleButton();
}

function refreshRoleButton() {
  const { customPrompts, activeRoleId } = getState().prefs;
  const role = customPrompts.find((r) => r.id === activeRoleId);
  roleNameEl.textContent = role ? (role.nameKey ? t(role.nameKey) : role.name) : t("chooseRole");
  roleNameEl.classList.toggle("unset", !role);
}

function openSettings() {
  renderProviderList(providerListEl);
  renderPromptRoles($("prompt-roles"));
  dialogStatus(settingsEl, "");
  settingsEl.showModal();
}

/** 编辑栏脚注行状态:常驻显示、可选中复制 */
function paneStatus(el, message, kind = "info") {
  el.textContent = message;
  el.dataset.kind = kind;
}

/* 双栏提示词(系统规则 / 用户模板) → 活动提示词;
   有激活角色时同步写回该角色,保证"正在编辑的就是角色本身" */
function promptInputToState() {
  const prefs = getState().prefs;
  const prompt = { system: promptSystemEl.value, user: promptUserEl.value };
  const patch = { prompt };
  if (prefs.activeRoleId && prefs.customPrompts.some((r) => r.id === prefs.activeRoleId)) {
    patch.customPrompts = prefs.customPrompts.map((r) =>
      r.id === prefs.activeRoleId ? { ...r, ...prompt } : r
    );
  }
  setPrefs(patch);
}

/* mousedown 与 mouseup 元素不同时, click 会派发在二者的最近公共祖先上:
   在输入框里拖选文字、松手落在弹窗背景时, 公共祖先恰是 <dialog> 本身,
   会被误判为"点击背景关闭"。故要求按下与松开都在背景上才关闭。 */
function closeOnBackdropClick(dialogEl) {
  let downOnBackdrop = false;
  dialogEl.addEventListener("mousedown", (e) => {
    downOnBackdrop = e.target === dialogEl;
  });
  dialogEl.addEventListener("mouseup", (e) => {
    if (downOnBackdrop && e.target === dialogEl) dialogEl.close();
  });
}

function refreshModelButton() {
  const cur = currentModel();
  modelNameEl.textContent = cur ? cur.name : t("chooseModel");
  modelNameEl.classList.toggle("unset", !cur);
}

/** 把翻译按钮上的 Ctrl ⏎ 角标同步成当前翻译快捷键 */
function refreshTranslateHint() {
  const label = getState().prefs.shortcuts.translate
    .split("+")
    .map((part) => (part === "Enter" ? "⏎" : part))
    .join("+");
  for (const btn of [translateBtn, reverseBtn]) btn.querySelector("kbd").textContent = label;
}

function updateCount() {
  countEl.textContent = t("count", { count: sourceEl.value.length });
}
