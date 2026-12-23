/* 站点配置：默认同源部署；可用 ?base=https://xxx 覆盖（跨域嵌入场景） */
window.SITE_CONFIG = (function () {
  var base = window.location.origin;
  try {
    var q = new URLSearchParams(window.location.search).get("base");
    if (q && /^https?:\/\//.test(q)) base = q.replace(/\/+$/, "");
  } catch (e) {}
  if (window.PROXY_BASE) base = window.PROXY_BASE;
  return { BASE: base, PREFIX: "/ai" };
})();
