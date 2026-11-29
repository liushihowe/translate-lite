import zh from "./lang/zh.js";
import en from "./lang/en.js";

const language = /^zh(?:-|$)/i.test(navigator.language || "") ? "zh" : "en";
const messages = language === "zh" ? zh : en;

export function t(key, values = {}) {
  const message = messages[key] ?? key; // 缺 key 时显示 key 名, 便于排查而不是整页崩溃
  return message.replace(/\{(\w+)\}/g, (match, name) =>
    name in values ? values[name] : match // 缺值保留字面占位符, 文案里的 {{text}} 不受影响
  );
}

export function applyTranslations() {
  for (const element of document.querySelectorAll("[data-i18n]")) {
    element.textContent = t(element.dataset.i18n);
  }
  for (const element of document.querySelectorAll("[data-i18n-placeholder]")) {
    element.placeholder = t(element.dataset.i18nPlaceholder);
  }
  for (const element of document.querySelectorAll("[data-i18n-title]")) {
    element.title = t(element.dataset.i18nTitle);
  }
  document.documentElement.lang = language === "zh" ? "zh-CN" : "en";
  document.title = t("pageTitle");
  document.querySelector('meta[name="description"]').content = t("description");
}
