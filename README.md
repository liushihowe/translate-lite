# 译流 Yiliu · Chinese–English Intertranslation  

A purely static, zero-dependency, zero-build Chinese–English intertranslation web page. It connects directly to any **OpenAI Chat Completions–compatible API** from the browser, supports streaming output (toggleable in Settings — turn it off to get the whole result at once), and includes a thinking mode (disabled by default). Providers must specify the full chat completion endpoint URL.  

The new configuration uses independent local storage keys; previous settings will not be imported automatically. You need to re-add providers and models.  

Settings now include one-click **JSON export/import** (the exported file contains API keys — keep it safe), so you can sync providers to other devices without re-typing anything.  

The color scheme follows the Material You design system, with light and dark themes that either follow the system preference or can be switched manually. Palette generated with [Wonderful-Color](https://liushihowe.github.io/Wonderful-Color/) — feedback is welcome at [GitHub Issues](https://github.com/liushihowe/End-to-end-translation/issues).  

The interface follows the browser's default language: Chinese for `zh` locales and English otherwise (including when no language is available). UI strings live in `js/lang/zh.js` and `js/lang/en.js`.  

Both the left and right panels are editable:  
- Enter text in the left panel and click "Translate to Right".  
- Enter text in the right panel and click "Translate to Left".  

Adding a provider starts from one-click presets (**DeepSeek / SiliconFlow / 腾讯混元 TokenHub**); only the API key needs typing. The Tencent preset can optionally route through a Cloudflare relay host (deploy `relay/worker.js` first) to bypass the browser CORS error. The translation prompt ships with a single built-in role — end-to-end, using the engine rules below; add your own roles with **＋ 新增角色**. Switch roles by clicking their capsule in Settings or from the toolbar prompt-role selector next to the model selector (`Ctrl + P`); the applied role is highlighted. Edits to the prompt panes are saved back into the applied role automatically — switching away and back never loses them. One shared **重命名** button renames the applied role inline (Enter commits, Esc cancels) and one shared **删除** button removes it; both act on the applied role. All roles travel with the JSON export/import. All shortcuts — translate, line break, prompt menu, model menu, settings, help, close, history recall (↑/↓) — are remappable through one uniform system: open the shortcut list with `Ctrl + /`, click a key, and press a new combo (shortcuts persist and travel with the config export). Any combo with a modifier (Ctrl / ⌘ / Alt / Shift) or a non-character key (arrows, F-keys, Enter) can be bound; Enter-family keys can be bound without modifiers (e.g. chat-style: `Enter` translates, `Shift + Enter` inserts a line break); unmatched Enter presses inside the text panes are blocked once line break is remapped. When "close" is remapped, the native `Esc` behavior is intercepted so only the configured key closes dialogs (the × button and clicking the backdrop always work).  
Successful translations are kept as history: press `↑` while the cursor is on the first line of a pane to restore the previous input together with its translation (`↓` steps forward while on the last line, stepping past the newest entry restores your draft; typing exits history mode). Both history keys are remappable; the readline caret behavior (line moves first, history recall at the edges) applies to bare `↑`/`↓`, while a remapped combo recalls immediately. Soft-wrapped long paragraphs count as a single line, so `↑` there always recalls history. History is capped at 100 entries / 512 KB (oldest dropped) and is included in the JSON export/import.

You can also translate by pressing `Ctrl+Enter` in the active input panel (`Cmd+Enter` on macOS). The "Copy" button in each panel copies the current content of that panel, including manually edited translations.  

---

## Supported Providers (Examples of Full API URLs)  

| Provider          | Full API URL                                                   | Model ID Example                  |  
|-------------------|----------------------------------------------------------------|-----------------------------------|  
| DeepSeek          | `https://api.deepseek.com/v1/chat/completions`                 | -                                 |  
| OpenAI            | `https://api.openai.com/v1/chat/completions`                   | `gpt-4o`, `gpt-3.5-turbo`         |  
| OpenRouter        | `https://openrouter.ai/api/v1/chat/completions`                | `mistralai/mistral-large`         |  

> *Note: Replace with your actual API keys or proxy domains if needed.*

> **TokenHub 混元翻译 (`tokenhub.tencentmaas.com`)**: 该服务未启用 CORS（`OPTIONS` 预检返回 405），浏览器直连会报 `Failed to fetch`。请先部署 [relay/worker.js](relay/worker.js)（Cloudflare Worker，免费额度即可）：登录 [dash.cloudflare.com](https://dash.cloudflare.com) → Workers & Pages → Create → Worker → 粘贴该文件内容并 Deploy，然后在平台里把"完整接口地址"填为 `https://<worker域名>/v1/chat/completions`（`*.workers.dev` 在中国大陆可能无法直连，可在 Worker 设置里绑定自定义域名）。Worker 只透传 `Authorization`/`Content-Type`，不记录任何密钥。若有自建服务器，也可用等价的 Nginx 反代（`location /v1/` 中对 `OPTIONS` 直接返回 204 + CORS 头，其余 `proxy_pass https://tokenhub.tencentmaas.com/v1/`）。  

---

## Thinking Mode  

To enable thinking mode, add the following to your extra parameters:  
```json
{"enable_thinking": true}
```  
Other models may use:  
```json
{"reasoning_effort": "high"}
```  

---

## Intertranslation Principle  

Each role maps to a **system prompt** (engine rules) plus a **user prompt template** where `{{text}}` is replaced with the input. The default engine prompt:  

```text
You are a pure Chinese-English translation engine.

Rules:
1. Detect the dominant language inside <translate_input>.
2. If the input is Chinese, translate it into English.
3. If the input is Others, translate it into Chinese.
4. Output only the translated text.
5. Do not output the tags, original text, explanations, notes, or conversation.
6. Preserve URLs, numbers, code, placeholders, and line breaks.
```

User message:  

```text
<translate_input>
{{text}}
</translate_input>
```

Both halves are editable side by side in Settings; roles apply to both at once.  

The model automatically detects the input language and translates it into the opposite direction in an end-to-end workflow—no manual language selection or detection required.  

---

## Directory Structure  

```
├── index.html       # Page structure  
├── styles.css       # Material You themes (light & dark variables)  
├── js/  
│   ├── main.js      # Entry point: event binding & translation flow  
│   ├── state.js     # State management & localStorage persistence  
│   ├── api.js       # OpenAI-compatible streaming calls (SSE parsing)  
│   └── ui.js        # Rendering fragments (menus, settings, status lines)  
├── relay/  
│   └── worker.js    # Optional Cloudflare Worker relay for CORS (TokenHub)  
├── favicon.svg  
└── .nojekyll        # Skip Jekyll on GitHub Pages
```
