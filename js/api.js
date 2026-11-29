/* ============================================================
   api.js — OpenAI Chat Completions 调用(浏览器直连,可选流式)
   ============================================================ */

/**
 * 请求 Chat Completions。流式模式经 SSE 增量回调吐出,兼容思考模型:
 * DeepSeek / Qwen 等网关会把思考内容放在 delta.reasoning_content。
 * 非流式模式一次性解析完整 JSON,正文与思考内容整段回调。
 *
 * @param {object} o
 * @param {string} o.endpointUrl 完整的 Chat Completions 接口地址
 * @param {string} o.apiKey
 * @param {string} o.model
 * @param {object} o.extra     并入 body 的附加参数(思考档位等)
 * @param {boolean} [o.stream=true] 是否流式输出
 * @param {string} o.system    系统提示词
 * @param {string} o.user      用户输入
 * @param {AbortSignal} o.signal
 * @param {(text:string)=>void} o.onDelta      正文增量
 * @param {(text:string)=>void} o.onReasoning  思考过程增量(可选)
 */
export async function chatCompletion({ endpointUrl, apiKey, model, extra = {}, stream = true, system, user, signal, onDelta, onReasoning }) {
  const resp = await fetch(endpointUrl, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      stream,
      messages: [
        ...(system ? [{ role: "system", content: system }] : []),
        { role: "user", content: user },
      ],
      ...extra,
    }),
  });

  if (!resp.ok || !resp.body) {
    let msg = `HTTP ${resp.status}`;
    const body = await resp.text();
    if (body) {
      try {
        const data = JSON.parse(body);
        msg = (typeof data?.error === "string" ? data.error : data?.error?.message)
          || data?.message || body;
      } catch {
        msg = body;
      }
    }
    throw new Error(msg);
  }

  if (!stream) {
    const body = await resp.text();
    let data;
    try {
      data = JSON.parse(body);
    } catch {
      throw new Error(body);
    }
    if (data.error) {
      throw new Error(typeof data.error === "string" ? data.error : data.error.message || JSON.stringify(data.error));
    }
    const message = data.choices?.[0]?.message || {};
    if (message.reasoning_content && onReasoning) onReasoning(message.reasoning_content);
    if (message.content) onDelta(message.content);
    return;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";

  function handleLine(line) {
    if (!line.startsWith("data:")) return false;

    const data = line.slice(5).trim();
    if (data === "[DONE]") return true;

    let chunk;
    try {
      chunk = JSON.parse(data);
    } catch {
      return false;
    }

    if (chunk.error) {
      throw new Error(typeof chunk.error === "string" ? chunk.error : chunk.error.message || JSON.stringify(chunk.error));
    }

    const delta = chunk.choices?.[0]?.delta || {};
    if (delta.reasoning_content && onReasoning) onReasoning(delta.reasoning_content);
    if (delta.content) onDelta(delta.content);
    return false;
  }

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });

    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (handleLine(line)) return;
    }
  }

  buf += decoder.decode();
  if (buf.trim()) handleLine(buf.trim());
}
