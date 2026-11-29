/* ============================================================
   TokenHub CORS 中继 — Cloudflare Worker
   ------------------------------------------------------------
   作用: TokenHub (tokenhub.tencentmaas.com) 不处理 OPTIONS 预检,
   浏览器直连会报 Failed to fetch。此 Worker 补上 CORS 头并原样转发。
   部署后翻译平台填写:
     https://<worker域名>/v1/chat/completions
   ============================================================ */

const UPSTREAM = "https://tokenhub.tencentmaas.com";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
};

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const upstreamUrl = new URL(url.pathname + url.search, UPSTREAM);

    /* 只透传身份与内容类型头; 不读取、不记录 API Key */
    const headers = new Headers();
    for (const name of ["Authorization", "Content-Type"]) {
      if (request.headers.has(name)) headers.set(name, request.headers.get(name));
    }

    /* 请求体是小 JSON, 整体缓冲后转发即可; 响应侧仍保持流式透传(SSE) */
    const body = request.method === "GET" || request.method === "HEAD"
      ? undefined
      : await request.arrayBuffer();

    const upstreamResponse = await fetch(upstreamUrl, {
      method: request.method,
      headers,
      body,
    });

    const responseHeaders = new Headers(upstreamResponse.headers);
    for (const [name, value] of Object.entries(CORS_HEADERS)) responseHeaders.set(name, value);
    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      headers: responseHeaders,
    });
  },
};
