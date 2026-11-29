/* ============================================================
   ui.js — DOM 渲染片段(菜单 / 设置面板 / 状态行)
   ============================================================ */

import { getState, currentModel, uid } from "./state.js";
import { t } from "./i18n.js";

export function esc(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/* ---------- 状态行:弹窗内常驻显示,可选中复制 ---------- */

export function dialogStatus(dialogEl, message, kind = "info") {
  const el = dialogEl.querySelector(".dialog-status");
  el.hidden = !message;
  el.textContent = message;
  el.dataset.kind = kind;
}

/* ---------- 模型弹出菜单 ---------- */

export function renderModelMenu(menuEl) {
  const { providers } = getState();
  const cur = currentModel();

  let html = "";
  for (const p of providers) {
    if (!p.models.length) continue;
    html += `<div class="menu-group"><div class="menu-group-title">${esc(p.name)}</div>`;
    for (const m of p.models) {
      const active = cur && cur.provider.id === p.id && cur.model === m.id;
      const hasExtra = m.extra && Object.keys(m.extra).length > 0;
      html += `
        <button class="menu-item${active ? " active" : ""}" data-pid="${p.id}" data-model="${esc(m.id)}">
          <svg class="check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 6 9 17l-5-5"/></svg>
          <span class="model-label" title="${esc(m.id)}">${esc(m.name)}</span>
          ${hasExtra ? `<span class="menu-badge" title="${esc(t("extraBadgeTitle"))}">${esc(t("extraBadge"))}</span>` : ""}
        </button>`;
    }
    html += `</div>`;
  }

  if (!html) {
    html = `<div class="menu-empty">${esc(t("menuEmpty"))}</div>`;
  }

  menuEl.innerHTML = html;
}

/* ---------- 提示词角色弹出菜单 ---------- */

export function renderRoleMenu(menuEl) {
  const { customPrompts, activeRoleId } = getState().prefs;
  let html = "";
  for (const role of customPrompts) {
    const name = role.nameKey ? t(role.nameKey) : role.name;
    const active = role.id === activeRoleId;
    html += `
      <button class="menu-item${active ? " active" : ""}" data-role="${esc(role.id)}">
        <svg class="check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 6 9 17l-5-5"/></svg>
        <span class="model-label" title="${esc(name)}">${esc(name)}</span>
      </button>`;
  }
  if (!html) {
    html = `<div class="menu-empty">${esc(t("roleMenuEmpty"))}</div>`;
  }
  menuEl.innerHTML = html;
}

/* ---------- 设置:提供商列表 ---------- */

/** 内置厂商预设:一键填充表单;API Key 始终由用户自填 */
export const PROVIDER_PRESETS = {
  deepseek: {
    name: "DeepSeek 官方",
    endpointUrl: "https://api.deepseek.com/v1/chat/completions",
    models: [
      { id: "deepseek-chat", name: "DeepSeek Chat", extra: {} },
      { id: "deepseek-reasoner", name: "DeepSeek Reasoner", extra: {} },
    ],
  },
  siliconflow: {
    name: "硅基流动 SiliconFlow",
    endpointUrl: "https://api.siliconflow.cn/v1/chat/completions",
    models: [
      { id: "deepseek-ai/DeepSeek-V3", name: "DeepSeek V3", extra: {} },
      { id: "Qwen/Qwen2.5-72B-Instruct", name: "Qwen2.5 72B", extra: {} },
    ],
  },
  tencent: {
    name: "腾讯混元 TokenHub",
    endpointUrl: "https://tokenhub.tencentmaas.com/v1/chat/completions",
    models: [
      { id: "hy-mt3-lite", name: "混元翻译 Lite", extra: {} },
      { id: "hy-mt3-plus", name: "混元翻译 Plus", extra: {} },
      { id: "hy-mt3-pro", name: "混元翻译 Pro", extra: {} },
    ],
  },
};

/* ---------- 快捷键列表 ---------- */

/** 可自定义的快捷键动作:面板里全部走同一套"点击改键"逻辑 */
export const SHORTCUT_ACTIONS = [
  { id: "translate", labelKey: "scTranslate" },
  { id: "newline", labelKey: "scNewline" },
  { id: "promptMenu", labelKey: "scPromptMenu" },
  { id: "modelMenu", labelKey: "scModel" },
  { id: "settings", labelKey: "scSettings" },
  { id: "help", labelKey: "scHelp" },
  { id: "close", labelKey: "scClose" },
  { id: "historyUp", labelKey: "scHistoryUp" },
  { id: "historyDown", labelKey: "scHistoryDown" },
];

const kbdsOfCombo = (combo) =>
  combo
    .split("+")
    .map((part) =>
      part === "Ctrl" ? "Ctrl / ⌘" : part === "ArrowUp" ? "↑" : part === "ArrowDown" ? "↓" : part
    )
    .map((part) => `<kbd>${esc(part)}</kbd>`)
    .join("");

/** 渲染快捷键列表:所有动作皆可点击改键,无固定行 */
export function renderShortcutsList(listEl) {
  const { shortcuts } = getState().prefs;
  listEl.innerHTML = SHORTCUT_ACTIONS.map((action) => `
    <div>
      <dt><button type="button" class="shortcut-key" data-shortcut-edit="${esc(action.id)}" title="${esc(t("scEditHint"))}">${kbdsOfCombo(shortcuts[action.id] || "")}</button></dt>
      <dd>${esc(t(action.labelKey))}</dd>
    </div>`)
    .join("");
}

/* ---------- 设置:提示词角色 ---------- */

/** 渲染提示词角色行:点击胶囊应用角色;共用"重命名/删除"按钮作用于激活角色 */
export function renderPromptRoles(rowEl) {
  const { customPrompts, activeRoleId } = getState().prefs;
  rowEl.hidden = !customPrompts.length;
  rowEl.innerHTML = customPrompts
    .map((role) => {
      const name = role.nameKey ? t(role.nameKey) : role.name;
      const active = role.id === activeRoleId;
      return `
      <span class="role-pair">
        <button type="button" class="ghost-btn small${active ? " active" : ""}" data-prompt-role="${esc(role.id)}">${esc(name)}</button>
      </span>`;
    })
    .join("");
}

/** 收集模型字段;额外参数以 JSON 对象并入请求体。 */

export function renderProviderList(listEl) {
  const { providers } = getState();
  if (!providers.length) {
    listEl.innerHTML = `<div class="empty-hint">${esc(t("providerEmpty"))}</div>`;
    return;
  }
  listEl.innerHTML = providers
    .map(
      (p) => `
      <div class="provider-row">
        <div class="provider-info">
          <b>${esc(p.name)}</b>
          <span class="provider-meta mono">${esc(p.endpointUrl)} · ${esc(t("providerModelCount", { count: p.models.length }))}</span>
        </div>
        <div class="provider-actions">
          <button class="ghost-btn small" data-edit="${p.id}">${esc(t("edit"))}</button>
          <button class="ghost-btn small danger" data-del="${p.id}">${esc(t("delete"))}</button>
        </div>
      </div>`
    )
    .join("");
}

/* ---------- 提供商表单(添加 / 编辑共用) ---------- */

export function openProviderForm(dialogEl, provider = null) {
  dialogEl.dataset.editing = provider ? provider.id : "";
  dialogStatus(dialogEl, "");
  dialogEl.querySelector("#pf-title").textContent = t(provider ? "providerFormEdit" : "providerFormAdd");
  dialogEl.querySelector("#pf-name").value = provider?.name || "";
  dialogEl.querySelector("#pf-url").value = provider?.endpointUrl || "";
  dialogEl.querySelector("#pf-key").value = provider?.apiKey || "";
  const modelsEl = dialogEl.querySelector("#pf-models");
  modelsEl.replaceChildren();
  for (const model of provider?.models?.length ? provider.models : [{}]) {
    addModelRow(modelsEl, model);
  }
  dialogEl.querySelector("#pf-key-visible").checked = false;
  dialogEl.querySelector("#pf-key").type = "password";
  dialogEl.querySelector("#pf-relay-row").hidden = true;
  dialogEl.querySelector("#pf-relay").value = "";
  dialogEl.showModal();
}

export function addModelRow(modelsEl, model = {}) {
  let extraText = '{"enable_thinking":false}';
  if (model.extra !== undefined) {
    extraText = Object.keys(model.extra).length ? JSON.stringify(model.extra) : "";
  }
  modelsEl.insertAdjacentHTML("beforeend", `
    <div class="model-row">
      <label class="field">
        <span data-i18n="modelId">${esc(t("modelId"))}</span>
        <input type="text" class="mono" data-model-id placeholder="deepseek-chat" value="${esc(model.id || "")}">
      </label>
      <label class="field">
        <span data-i18n="displayName">${esc(t("displayName"))}</span>
        <input type="text" data-model-name placeholder="DeepSeek Chat" value="${esc(model.name || "")}">
      </label>
      <button type="button" class="ghost-btn small danger" data-remove-model data-i18n="removeModel">${esc(t("removeModel"))}</button>
      <label class="field model-extra">
        <span data-i18n="extraParams">${esc(t("extraParams"))}</span>
        <input type="text" class="mono" data-model-extra value="${esc(extraText)}">
      </label>
    </div>`);
}

/** 把厂商预设填进表单(名称 / 接口地址 / 模型行);API Key 不动 */
export function applyProviderPreset(dialogEl, preset) {
  dialogEl.querySelector("#pf-name").value = preset.name;
  dialogEl.querySelector("#pf-url").value = preset.endpointUrl;
  const modelsEl = dialogEl.querySelector("#pf-models");
  modelsEl.replaceChildren();
  for (const model of preset.models) addModelRow(modelsEl, model);
}

/** 收集模型字段;额外参数以 JSON 对象并入请求体。 */
export function collectProviderForm(dialogEl) {
  const name = dialogEl.querySelector("#pf-name").value.trim();
  const endpointUrl = dialogEl.querySelector("#pf-url").value.trim();
  const apiKey = dialogEl.querySelector("#pf-key").value.trim();

  const models = [];
  const rows = dialogEl.querySelectorAll(".model-row");
  for (const [i, row] of rows.entries()) {
    const id = row.querySelector("[data-model-id]").value.trim();
    const modelName = row.querySelector("[data-model-name]").value.trim();
    const extraRaw = row.querySelector("[data-model-extra]").value.trim();

    if (!id) return formError(dialogEl, t("requiredModelId", { number: i + 1 }));
    if (!modelName) return formError(dialogEl, t("requiredDisplayName", { number: i + 1 }));
    if (models.some((model) => model.id === id)) return formError(dialogEl, t("duplicateModelId", { id }));

    let extra = {};
    if (extraRaw) {
      try {
        extra = JSON.parse(extraRaw);
        if (typeof extra !== "object" || !extra || Array.isArray(extra)) throw 0;
      } catch {
        return formError(dialogEl, t("invalidExtra", { number: i + 1 }));
      }
    }
    models.push({ id, name: modelName, extra });
  }

  if (!name) return formError(dialogEl, t("requiredName"));
  if (!/^https?:\/\//.test(endpointUrl)) return formError(dialogEl, t("invalidEndpoint"));
  if (!apiKey) return formError(dialogEl, t("requiredKey"));
  if (!models.length) return formError(dialogEl, t("requiredModels"));

  const id = dialogEl.dataset.editing || uid();
  return { id, name, endpointUrl, apiKey, models };
}

/** 校验失败:状态行显示错误后终止收集 */
function formError(dialogEl, message) {
  dialogStatus(dialogEl, message, "error");
  return null;
}
