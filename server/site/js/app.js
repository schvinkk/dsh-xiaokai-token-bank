/* 小K 模型中转站 v2.0 · Signal Desk 单页应用（零依赖，无构建） */
(function () {
  "use strict";
  var CFG = window.SITE_CONFIG || { BASE: window.location.origin, PREFIX: "/ai" };
  var API = (CFG.BASE || "") + CFG.PREFIX;
  var EMBED = false;
  try { EMBED = new URLSearchParams(location.search).get("embed") === "1"; } catch (e) {}
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    raw: function (k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } },
    setRaw: function (k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} }
  };
  var money = function (n, d) { return Number(n || 0).toFixed(d == null ? 2 : d); };
  var num = function (n) { return Number(n || 0).toLocaleString("zh-CN"); };
  var pct = function (a, b) { return b ? Math.min(100, Math.max(0, (a / b) * 100)) : 0; };
  var parseDate = function (s) {
    if (!s) return null;
    var str = String(s);
    if (!/[zZ]$|[+-]\d\d:?\d\d$/.test(str)) str = str.indexOf("T") >= 0 ? str + "Z" : str.replace(" ", "T") + "Z";
    var d = new Date(str);
    return isNaN(d.getTime()) ? null : d;
  };
  var p2 = function (x) { return x < 10 ? "0" + x : "" + x; };
  var fmtTime = function (s) { var d = parseDate(s); if (!d) return "—"; return (d.getMonth() + 1) + "-" + p2(d.getDate()) + " " + p2(d.getHours()) + ":" + p2(d.getMinutes()); };
  var fmtFull = function (s) { var d = parseDate(s); if (!d) return "—"; return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()) + " " + p2(d.getHours()) + ":" + p2(d.getMinutes()); };
  var fmtDay = function (d) { return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); };
  var uid = function () { return "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); };

  /* ---------- 图标（线性 SVG，无 emoji） ---------- */
  var I = {
    grid: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
    box: '<svg viewBox="0 0 24 24"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>',
    chat: '<svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.2A8 8 0 1 1 21 12z"/></svg>',
    key: '<svg viewBox="0 0 24 24"><circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l2.5 2.5M13.5 9.5L16 12"/></svg>',
    chart: '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
    wallet: '<svg viewBox="0 0 24 24"><path d="M3 7h15a3 3 0 0 1 3 3v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/><path d="M3 7l12-3v3M16 13h2"/></svg>',
    book: '<svg viewBox="0 0 24 24"><path d="M4 5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2V5z"/><path d="M8 7h6M8 11h6M8 15h4"/></svg>',
    pulse: '<svg viewBox="0 0 24 24"><path d="M3 12h4l2.5-7 5 14L17 12h4"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h.1a1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
    sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    moon: '<svg viewBox="0 0 24 24"><path d="M21 12.8A8.5 8.5 0 1 1 11.2 3 6.6 6.6 0 0 0 21 12.8z"/></svg>',
    monitor: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/></svg>',
    refresh: '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/></svg>',
    rotate: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5"/></svg>',
    power: '<svg viewBox="0 0 24 24"><path d="M12 3v9"/><path d="M18.4 6.6a9 9 0 1 1-12.8 0"/></svg>',
    star: '<svg viewBox="0 0 24 24"><path d="M12 3l2.8 5.8 6.2.9-4.5 4.4 1.1 6.2L12 17.4 6.4 20.3l1.1-6.2L3 9.7l6.2-.9L12 3z"/></svg>',
    send: '<svg viewBox="0 0 24 24"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/></svg>',
    stop: '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
    sliders: '<svg viewBox="0 0 24 24"><path d="M4 6h10M18 6h2M4 12h2M10 12h10M4 18h7M15 18h5"/><circle cx="16" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="13" cy="18" r="2"/></svg>',
    clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    history: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/></svg>',
    x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    arrow: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    download: '<svg viewBox="0 0 24 24"><path d="M12 3v12M7 11l5 5 5-5M4 21h16"/></svg>',
    gift: '<svg viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="4"/><path d="M5 12v8h14v-8M12 8v12"/><path d="M12 8C10 3 5 4 6 6.5S10 8 12 8zm0 0c2-5 7-4 6-1.5S14 8 12 8z"/></svg>',
    ticket: '<svg viewBox="0 0 24 24"><path d="M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v1.5a2 2 0 0 0 0 3V16a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2.5a2 2 0 0 0 0-3V9z"/><path d="M14 7v10" stroke-dasharray="2 2"/></svg>',
    users: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 5a3.5 3.5 0 0 1 0 7M18 14.5a5.5 5.5 0 0 1 3.5 5.5"/></svg>',
    shield: '<svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z"/><path d="M9 12l2 2 4-4"/></svg>',
    logout: '<svg viewBox="0 0 24 24"><path d="M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5"/><path d="M15 16l4-4-4-4M19 12H9"/></svg>',
    external: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"/></svg>',
    user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
    zap: '<svg viewBox="0 0 24 24"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/></svg>',
    receipt: '<svg viewBox="0 0 24 24"><path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2V3z"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>',
    link: '<svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></svg>',
    info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4l11-11-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>',
    terminal: '<svg viewBox="0 0 24 24"><path d="M4 17l6-5-6-5M12 19h8"/></svg>',
    server: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/></svg>',
    gift2: '<svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="9"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7"/></svg>',
    up: '<svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6"/></svg>'
  };
  var ico = function (n) { return (I[n] || "").replace("<svg ", '<svg class="ic" '); };

  /* ---------- 状态 ---------- */
  var INIT_UID = store.raw("proxy_uid");
  var S = {
    token: store.raw("proxy_token") || store.raw("proxy_key") || "",
    user: store.raw("proxy_user"), userId: INIT_UID, email: store.raw("proxy_email"), me: null,
    view: "overview", health: null, models: [], catalog: [], keys: [], balance: 0, binfo: null,
    usage: [], summary: null, tx: [], referral: null,
    usageDays: 30, usageMetric: "cost", usageModel: "", txFilter: "all",
    modelFilter: { q: "", provider: "", tag: "", favOnly: false }, favs: store.get("xkb_fav_models", []),
    chat: loadChatState(INIT_UID),
    streaming: false, abort: null, _chatRAF: 0,
    adminKey: store.raw("xkb_admin_key"), adminTab: "stats", adminUsers: null, adminCodes: [], adminSettings: null,
    adminUsage: [], adminStats: null, adminQ: "", adminBatchCodes: [],
    docTab: "curl", probe: null, probeLoading: false, probeAt: null,
    recentKey: "", loading: {},
    paletteOpen: false, paletteItems: [], paletteIndex: 0, paletteQuery: "",
    _annDismissed: store.raw("xkb_ann_hidden") || ""
  };
  S.pendingRef = "";
  try { S.pendingRef = new URLSearchParams(location.search).get("ref") || ""; } catch (e) {}

  function chatStorageKey(userId) { return "xkb_chat_v2_" + (userId || "guest"); }
  function loadChatState(userId) {
    var saved = store.get(chatStorageKey(userId), null);
    if (saved && Array.isArray(saved.sessions)) {
      if (!saved.params) saved.params = { temp: 0.7, effort: "", sys: "" };
      return saved;
    }
    var out = { sessions: [], activeId: "", params: { temp: 0.7, effort: "", sys: "" } };
    var old = store.get("xkb_chat_v1", null);
    if (old && old.msgs && old.msgs.length && userId) {
      var s = { id: uid(), title: titleFrom(old.msgs), model: old.model || "", msgs: cleanMsgs(old.msgs), createdAt: Date.now(), updatedAt: Date.now() };
      out.sessions.push(s); out.activeId = s.id;
      out.params = { temp: old.temp == null ? 0.7 : old.temp, effort: old.effort || "", sys: old.sys || "" };
    }
    return out;
  }
  function cleanMsgs(list) {
    return (list || []).filter(function (m) { return m && (m.role === "user" || m.role === "assistant"); }).map(function (m) {
      return { role: m.role, content: m.content || "", thinking: m.thinking || "", error: m.error || "", model: m.model || "", latency: m.latency || 0, tokens: m.tokens || 0 };
    });
  }
  function titleFrom(msgs) {
    var first = (msgs || []).filter(function (m) { return m.role === "user" && m.content; })[0];
    if (!first) return "新对话";
    var t = String(first.content).replace(/\s+/g, " ").trim();
    return t.length > 20 ? t.slice(0, 20) + "…" : t;
  }
  function saveChat() {
    try { localStorage.setItem(chatStorageKey(S.userId), JSON.stringify(S.chat)); } catch (e) {}
  }
  function activeSession() {
    if (!S.chat || !Array.isArray(S.chat.sessions)) S.chat = loadChatState(S.userId);
    var s = S.chat.sessions.filter(function (x) { return x.id === S.chat.activeId; })[0];
    if (!s) { s = S.chat.sessions[0] || null; S.chat.activeId = s ? s.id : ""; }
    return s;
  }
  function newSession() {
    var s = { id: uid(), title: "新对话", model: defaultChatModel(), msgs: [], createdAt: Date.now(), updatedAt: Date.now() };
    S.chat.sessions.unshift(s); S.chat.activeId = s.id; saveChat(); return s;
  }
  function defaultChatModel() {
    var list = S.models.filter(function (m) { return m.status !== "unavailable"; });
    var alias = list.filter(function (m) { return String(m.id).indexOf("xkb-") === 0; })[0];
    return (alias || list[0] || { id: "" }).id;
  }

  /* ---------- 标签映射 ---------- */
  var TAG = { reasoning: "推理", vision: "多模态", coding: "代码", fast: "极速", general: "通用" };
  var TAGCLS = { reasoning: "brand", vision: "teal", coding: "warn", fast: "teal", general: "" };
  var PROVIDER = { nvidia: "NVIDIA", amd: "AMD Radeon", dsh: "DSH 本机", deepseek: "DeepSeek", zhipu: "智谱", qwen: "通义千问" };
  var TX_LABEL = { signin: "每日签到", redeem: "兑换码", usage: "调用扣费", bonus: "注册赠送", invite: "邀请奖励", admin: "管理员调账", refund: "退款" };
  var TX_ICON = { signin: "gift", redeem: "ticket", usage: "zap", bonus: "gift", invite: "users", admin: "edit", refund: "rotate" };

  /* ---------- 请求 ---------- */
  function authHeaders(json, extra) {
    var h = {};
    if (json) h["Content-Type"] = "application/json";
    if (S.token) h.Authorization = "Bearer " + S.token;
    if (extra) Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
    return h;
  }
  function api(path, opts) {
    opts = opts || {};
    var hasBody = opts.body !== undefined;
    var init = { method: opts.method || (hasBody ? "POST" : "GET"), headers: authHeaders(hasBody && !(opts.body instanceof FormData), opts.headers) };
    if (hasBody) init.body = opts.body instanceof FormData ? opts.body : JSON.stringify(opts.body);
    if (opts.signal) init.signal = opts.signal;
    return fetch(API + path, init).then(function (res) {
      if (opts.raw) return { ok: res.ok, status: res.status, res: res, data: {} };
      return res.text().then(function (txt) {
        var data; try { data = txt ? JSON.parse(txt) : {}; } catch (e) { data = { raw: txt }; }
        return { ok: res.ok, status: res.status, data: data, res: res };
      });
    }).catch(function () {
      return { ok: false, status: 0, data: { detail: opts.signal && opts.signal.aborted ? "已停止" : "网络错误，请检查服务是否在线" } };
    });
  }
  function adminApi(path, opts) {
    opts = opts || {};
    var hasBody = opts.body !== undefined;
    var h = { "X-Admin-Key": S.adminKey };
    if (hasBody) h["Content-Type"] = "application/json";
    return api("/admin" + path, { method: opts.method || (hasBody ? "POST" : "GET"), body: opts.body, headers: h });
  }
  function errText(d, fb) {
    if (!d) return fb || "请求失败";
    if (typeof d.detail === "string") return d.detail;
    if (d.detail && d.detail.message) return d.detail.message;
    if (Array.isArray(d.detail)) return d.detail.map(function (x) { return x.msg || JSON.stringify(x); }).join("；");
    if (typeof d.error === "string") return d.error;
    if (d.error && d.error.message) return d.error.message;
    return fb || "请求失败";
  }
  function toast(msg, kind) {
    var w = $("#toasts"); if (!w) return;
    var el = document.createElement("div"); el.className = "toast " + (kind || ""); el.textContent = msg; w.appendChild(el);
    setTimeout(function () { el.style.opacity = "0"; el.style.transform = "translateY(6px)"; setTimeout(function () { el.remove(); }, 260); }, 2800);
  }
  function fallbackCopy(text) {
    var ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); } catch (e) {} ta.remove();
  }
  function copy(text, okMsg) {
    var done = function () { toast(okMsg || "已复制到剪贴板", "ok"); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
    else { fallbackCopy(text); done(); }
  }
  function openModal(id) { var m = $("#" + id); if (m) m.hidden = false; document.body.style.overflow = "hidden"; }
  function closeModal(id) {
    var m = $("#" + id); if (m) m.hidden = true;
    if (!$$(".modal").some(function (x) { return !x.hidden; })) document.body.style.overflow = "";
  }
  function confirmDialog(title, html, okText, onOk, danger) {
    $("#dialogCard").innerHTML = '<button class="icon-btn modal-x" data-close="dialogModal" aria-label="关闭">✕</button><h2 style="margin:0 0 8px;font-size:17px">' + esc(title) + '</h2><p class="muted" style="margin:0 0 16px;line-height:1.75">' + html + '</p><div class="row gap wrap"><button class="btn ' + (danger ? "danger" : "primary") + '" id="confirmOk">' + esc(okText || "确认") + '</button><button class="btn" data-close="dialogModal">取消</button></div>';
    openModal("dialogModal");
    var btn = $("#confirmOk");
    btn.onclick = function () {
      btn.disabled = true;
      Promise.resolve(onOk()).then(function () { closeModal("dialogModal"); }, function () { btn.disabled = false; });
    };
  }

  /* ---------- Markdown 渲染（安全转义） ---------- */
  function md(src) {
    var text = String(src == null ? "" : src).replace(/\r\n/g, "\n");
    var blocks = [];
    text = text.replace(/```([\w+#.-]*)[ \t]*\n?([\s\S]*?)```/g, function (m, lang, code) {
      blocks.push('<pre><button class="code-copy" type="button">复制</button><code>' + esc(code.replace(/\n$/, "")) + "</code></pre>");
      return "\u0000B" + (blocks.length - 1) + "\u0000";
    });
    var inline = [];
    text = esc(text);
    text = text.replace(/`([^`\n]+)`/g, function (m, c) { inline.push("<code>" + c + "</code>"); return "\u0000I" + (inline.length - 1) + "\u0000"; });
    text = text.replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>").replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<i>$2</i>");
    var lines = text.split("\n"), out = [], i = 0, list = null;
    function closeList() { if (list) { out.push("</" + list + ">"); list = null; } }
    function isTableStart(idx) { return lines[idx].indexOf("|") >= 0 && idx + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[idx + 1]); }
    function isBlockStart(idx) {
      var ln = lines[idx];
      if (isTableStart(idx) || /^\u0000B\d+\u0000$/.test(ln.trim())) return true;
      return /^\s*(#{1,4}\s|[-*]\s|\d+[.)]\s|&gt;)/.test(ln);
    }
    while (i < lines.length) {
      var line = lines[i], m;
      if (/^\s*$/.test(line)) { closeList(); i++; continue; }
      if (isTableStart(i)) {
        closeList();
        var parseRow = function (ln) { return ln.replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|").map(function (c) { return c.trim(); }); };
        var head = parseRow(line); i += 2; var rows = [];
        while (i < lines.length && lines[i].trim() !== "" && lines[i].indexOf("|") >= 0) { rows.push(parseRow(lines[i])); i++; }
        out.push("<table><thead><tr>" + head.map(function (c) { return "<th>" + c + "</th>"; }).join("") + "</tr></thead><tbody>" + rows.map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + c + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table>");
        continue;
      }
      if (/^\u0000B\d+\u0000$/.test(line.trim())) { closeList(); out.push(line.trim()); i++; continue; }
      if ((m = line.match(/^\s*#{1,4}\s+(.+)$/))) { closeList(); var h = m[1].length >= 3 ? 3 : 2; out.push("<h" + h + ">" + m[1] + "</h" + h + ">"); i++; continue; }
      if ((m = line.match(/^\s*[-*]\s+(.+)$/))) { if (list !== "ul") { closeList(); list = "ul"; out.push("<ul>"); } out.push("<li>" + m[1] + "</li>"); i++; continue; }
      if ((m = line.match(/^\s*\d+[.)]\s+(.+)$/))) { if (list !== "ol") { closeList(); list = "ol"; out.push("<ol>"); } out.push("<li>" + m[1] + "</li>"); i++; continue; }
      if ((m = line.match(/^\s*&gt;\s?(.*)$/))) { closeList(); out.push("<blockquote>" + m[1] + "</blockquote>"); i++; continue; }
      closeList();
      var para = [line]; i++;
      while (i < lines.length && lines[i].trim() !== "" && !isBlockStart(i)) { para.push(lines[i]); i++; }
      out.push("<p>" + para.join("<br>") + "</p>");
    }
    closeList();
    var html = out.join("");
    html = html.replace(/\u0000B(\d+)\u0000/g, function (m, idx) { return blocks[Number(idx)]; });
    html = html.replace(/\u0000I(\d+)\u0000/g, function (m, idx) { return inline[Number(idx)]; });
    return html;
  }

  /* ---------- 展示小工具 ---------- */
  function tagsHtml(tags) {
    return (tags || []).map(function (t) { return '<span class="badge ' + (TAGCLS[t] || "") + '">' + esc(TAG[t] || t) + "</span>"; }).join(" ");
  }
  function providerDot(p) { return '<span class="provider-dot ' + esc(p || "") + '"></span>'; }
  function provName(p) { return PROVIDER[p] || p || "auto"; }
  function statusBadge(st) {
    if (st === "available") return '<span class="badge ok">可用</span>';
    if (st === "degraded") return '<span class="badge warn">降级</span>';
    return '<span class="badge err">不可用</span>';
  }
  function statCard(k, v, s, accent) {
    return '<div class="stat' + (accent ? " accent" : "") + '"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="s">' + (s || "") + "</div></div>";
  }
  function emptyHtml(title, sub, icon, btn) {
    return '<div class="empty">' + ico(icon || "info") + "<b>" + esc(title) + "</b>" + (sub ? "<div>" + sub + "</div>" : "") + (btn || "") + "</div>";
  }
  function barsHtml(items, valueKey, fmt, altClass) {
    if (!items || !items.length) return "";
    var vals = items.map(function (d) { return Number(d[valueKey] || 0); });
    var max = Math.max.apply(null, vals.concat([0])) || 1;
    var bars = items.map(function (d) {
      var v = Number(d[valueKey] || 0), h = v <= 0 ? 0 : Math.max(2, (v / max) * 100);
      var title = (d.date || "") + " · " + fmt(v);
      return '<div class="barcol" title="' + esc(title) + '"><i class="' + (altClass || "") + '" style="height:' + h.toFixed(1) + '%"></i></div>';
    }).join("");
    var n = items.length, labels = [];
    var step = Math.max(1, Math.ceil(n / 6));
    for (var i = 0; i < n; i += step) labels.push({ i: i, txt: String(items[i].date || "").slice(5) });
    if (n && labels[labels.length - 1].i !== n - 1) labels.push({ i: n - 1, txt: String(items[n - 1].date || "").slice(5) });
    var axis = labels.map(function (l) { return '<span style="left:' + ((l.i + .5) / n * 100).toFixed(2) + '%">' + esc(l.txt) + "</span>"; }).join("");
    return '<div class="bars">' + bars + '</div><div class="chart-x">' + axis + "</div>";
  }
  function loginCta(msg, sub) {
    return '<div class="card" style="padding:54px 20px;text-align:center"><div class="empty-chat" style="max-width:420px"><div class="ec-logo">K</div><b>' + esc(msg) + '</b><p class="muted small">' + esc(sub || "") + '</p><div style="margin-top:14px"><button class="btn primary" data-auth="login">登录 / 注册</button></div></div></div>';
  }

  /* ---------- 登录态 ---------- */
  function loggedIn() { return !!S.token; }
  function saveSession(r, remember) {
    var tok = r.access_token || r.api_key || "";
    if (!tok) return;
    S.token = tok;
    if (r.username) S.user = r.username;
    if (r.user_id) S.userId = String(r.user_id);
    if (r.email) S.email = r.email;
    if (r.api_key) S.recentKey = r.api_key;
    if (r.balance != null) S.balance = Number(r.balance);
    store.setRaw("proxy_token", S.token); store.setRaw("proxy_key", S.token);
    store.setRaw("proxy_user", S.user); store.setRaw("proxy_uid", S.userId); store.setRaw("proxy_email", S.email);
    try { localStorage.setItem("xz_acct", JSON.stringify({ key: S.token, username: S.user, userId: S.userId || null })); } catch (e) {}
    S.chat = loadChatState(S.userId);
    applyAuthUI();
  }
  function updateToken(tok) {
    if (!tok) return;
    S.token = tok; store.setRaw("proxy_token", tok); store.setRaw("proxy_key", tok);
    try { localStorage.setItem("xz_acct", JSON.stringify({ key: tok, username: S.user, userId: S.userId || null })); } catch (e) {}
  }
  function clearAuthState() {
    S.token = ""; S.user = ""; S.userId = ""; S.email = ""; S.me = null; S.balance = 0; S.binfo = null;
    S.keys = []; S.usage = []; S.summary = null; S.tx = []; S.referral = null; S.recentKey = "";
    S.chat = loadChatState(""); S.streaming = false; S.abort = null;
    store.setRaw("proxy_token", ""); store.setRaw("proxy_key", ""); store.setRaw("proxy_user", ""); store.setRaw("proxy_uid", ""); store.setRaw("proxy_email", "");
    try { localStorage.removeItem("xz_acct"); } catch (e) {}
    applyAuthUI();
  }
  function logout() {
    var tok = S.token;
    if (tok) api("/auth/logout", { method: "POST", body: {}, headers: { Authorization: "Bearer " + tok } }).catch(function () {});
    clearAuthState();
    showView("overview");
    toast("已退出登录", "ok");
  }
  function authExpired() {
    if (!S.token) return;
    clearAuthState();
    toast("登录已失效，请重新登录", "err");
    showAuth("login");
    renderCurrent();
  }
  function applyAuthUI() {
    document.body.classList.toggle("logged-in", loggedIn()); document.body.classList.toggle("logged-out", !loggedIn());
    var side = $("#sideUser"), area = $("#authArea"), topBal = $("#topBalance");
    if (side) {
      if (loggedIn()) {
        side.innerHTML = '<div class="uc-row" id="sideAccount" role="button" tabindex="0" style="cursor:pointer"><div class="avatar">' + esc((S.user || "?").slice(0, 1).toUpperCase()) + '</div><div class="grow"><b>' + esc(S.user || "已登录") + '</b><small>已登录 · 账号设置</small></div></div><div class="uc-bal"><span>账户余额</span><b>¥' + money(S.balance) + '</b></div><button class="btn sm ghost block mt" id="sideLogout">退出登录</button>';
      } else {
        side.innerHTML = '<div class="uc-row"><div class="avatar">?</div><div class="grow"><b>未登录</b><small style="color:var(--muted);font-weight:500">登录后开始调用</small></div></div><button class="btn primary sm block mt" id="sideLogin">登录 / 注册</button>';
      }
    }
    if (area) {
      if (loggedIn()) area.innerHTML = '<button class="avatar-btn" id="topAccount" title="账号设置"><span class="avatar">' + esc((S.user || "?").slice(0, 1).toUpperCase()) + '</span><span>' + esc(S.user || "账号") + "</span></button>";
      else area.innerHTML = '<button class="btn sm primary" id="topLogin">登录</button>';
    }
    if (topBal) { topBal.hidden = !loggedIn(); topBal.textContent = "余额 ¥" + money(S.balance); }
    ["sideLogin", "topLogin"].forEach(function (id) { var el = $("#" + id); if (el) el.onclick = function () { showAuth("login"); }; });
    ["sideLogout"].forEach(function (id) { var el = $("#" + id); if (el) el.onclick = logout; });
    ["topAccount", "sideAccount"].forEach(function (id) { var el = $("#" + id); if (el) el.onclick = openAccount; });
  }
  function showAuth(tab, msg) {
    openModal("authModal"); setAuthTab(tab || "login"); $("#authMsg").textContent = msg || ""; $("#authMsg").className = "form-msg" + (msg ? " err" : "");
    setTimeout(function () { var f = tab === "register" ? $("#rgUser") : $("#lgUser"); if (f) f.focus(); }, 60);
  }
  function setAuthTab(tab, keepMsg) {
    $$("#authTabs button").forEach(function (b) { b.classList.toggle("on", b.dataset.tab === tab); });
    $("#loginForm").hidden = tab !== "login"; $("#registerForm").hidden = tab !== "register";
    $("#authModalTitle").textContent = tab === "register" ? "创建你的账号" : "欢迎回来";
    $("#authModalSub").textContent = tab === "register" ? "注册即得赠送额度，邀请好友双方再得奖励" : "登录后即可用在线对话、管理 API Key 与用量";
    var meta = (S.health && S.health.meta) || {};
    var rgBtn = $("#rgBtn");
    if (rgBtn) {
      var closed = meta.registration_enabled === false;
      rgBtn.disabled = closed; rgBtn.textContent = closed ? "当前暂未开放注册" : "注册并领取额度";
    }
    if (!keepMsg) { $("#authMsg").textContent = meta.registration_enabled === false && tab === "register" ? "站点管理员暂时关闭了新用户注册" : ""; $("#authMsg").className = "form-msg" + (meta.registration_enabled === false && tab === "register" ? " err" : ""); }
    var ref = $("#rgRef"); if (ref && !ref.value && S.pendingRef) ref.value = S.pendingRef;
  }
  function afterLogin() {
    S.probe = null; S.summary = null; S.usage = [];
    loadBalance(); loadKeys(); loadModels(); loadUsage(); loadWallet();
    var target = (S.view === "keys" || S.view === "usage" || S.view === "wallet" || S.view === "chat" || S.view === "overview") ? S.view : "overview";
    showView(target);
  }
  function openAccount() {
    if (!loggedIn()) { showAuth("login"); return; }
    var me = S.me || {}; var u = me.username || S.user; var email = me.email || S.email || "";
    $("#accountCard").innerHTML =
      '<button class="icon-btn modal-x" data-close="accountModal" aria-label="关闭">✕</button>' +
      '<div class="auth-brand"><div class="avatar" style="width:38px;height:38px;border-radius:10px;font-size:15px">' + esc((u || "?").slice(0, 1).toUpperCase()) + '</div><div><h2 style="margin:0;font-size:18px">' + esc(u || "账号") + '</h2><p>' + esc(email || "未填写邮箱") + ' · 余额 ¥' + money(S.balance) + '</p></div></div>' +
      '<div class="tabs" id="accTabs"><button class="on" data-atab="profile">账号资料</button><button data-atab="security">修改密码</button><button data-atab="about">关于会话</button></div>' +
      '<div id="accBody"></div>';
    function renderAccTab(tab) {
      $$("#accTabs button").forEach(function (b) { b.classList.toggle("on", b.dataset.atab === tab); });
      var b = $("#accBody");
      if (tab === "profile") {
        b.innerHTML = '<form class="form" id="accEmailForm"><label>用户名<input class="input" value="' + esc(u || "") + '" disabled></label><label>邮箱<input class="input" id="accEmail" type="email" value="' + esc(email) + '" required></label><button class="btn primary" type="submit" id="accEmailBtn">保存邮箱</button><p class="form-msg" id="accEmailMsg"></p></form><div class="row gap mt"><button class="btn ghost" data-close="accountModal" data-go="wallet">额度中心</button><button class="btn danger" id="accLogout" style="margin-left:auto">退出登录</button></div>';
        $("#accEmailForm").onsubmit = function (e) {
          e.preventDefault(); var v = $("#accEmail").value.trim(); if (!v) return;
          api("/auth/profile", { method: "PATCH", body: { email: v } }).then(function (r) {
            var m = $("#accEmailMsg");
            if (r.ok) { S.email = r.data.email || v; S.me = r.data; store.setRaw("proxy_email", S.email); applyAuthUI(); m.textContent = "邮箱已更新"; m.className = "form-msg ok"; toast("邮箱已更新", "ok"); }
            else { m.textContent = errText(r.data, "保存失败"); m.className = "form-msg err"; }
          });
        };
        $("#accLogout").onclick = function () { closeModal("accountModal"); logout(); };
      } else if (tab === "security") {
        b.innerHTML = '<form class="form" id="accPassForm"><label>当前密码<input class="input" id="accOld" type="password" autocomplete="current-password" required></label><label>新密码<input class="input" id="accNew" type="password" autocomplete="new-password" required minlength="6" placeholder="至少 6 位"></label><label>确认新密码<input class="input" id="accNew2" type="password" autocomplete="new-password" required></label><button class="btn primary" type="submit" id="accPassBtn">修改密码</button><p class="form-msg" id="accPassMsg"></p></form><p class="small muted" style="margin:10px 0 0;line-height:1.7">修改密码后，其他设备上的登录会话会自动失效；已创建的 API Key 不受影响，仍可继续调用。</p>';
        $("#accPassForm").onsubmit = function (e) {
          e.preventDefault(); var m = $("#accPassMsg");
          var oldp = $("#accOld").value, np = $("#accNew").value, np2 = $("#accNew2").value;
          if (np !== np2) { m.textContent = "两次输入的新密码不一致"; m.className = "form-msg err"; return; }
          var btn = $("#accPassBtn"); btn.disabled = true;
          api("/auth/change-password", { body: { old_password: oldp, new_password: np } }).then(function (r) {
            btn.disabled = false;
            if (r.ok) { if (r.data.access_token) updateToken(r.data.access_token); m.textContent = "密码已修改，当前设备保持登录"; m.className = "form-msg ok"; $("#accPassForm").reset(); toast("密码已修改", "ok"); }
            else { m.textContent = errText(r.data, "修改失败"); m.className = "form-msg err"; }
          });
        };
      } else {
        b.innerHTML = '<div class="card" style="background:var(--panel2);box-shadow:none"><p class="small muted" style="margin:0;line-height:1.8">在线对话、Key 管理和签到使用独立的<b>会话令牌</b>（<span class="mono">xkb_sess_…</span>）鉴权，有效期 7 天；它与你的 API Key 分离，所以重新登录不会轮换或作废正在使用的 Key。</p></div><div class="row gap wrap mt"><button class="btn ghost" data-close="accountModal" data-go="docs">查看接入文档</button><button class="btn ghost" data-close="accountModal" data-go="usage">查看用量</button></div>';
      }
    }
    $$("#accTabs button", $("#accountCard")).forEach(function (b2) { b2.onclick = function () { renderAccTab(b2.dataset.atab); }; });
    renderAccTab("profile");
    openModal("accountModal");
    if (!S.me) loadMe();
  }

  /* ---------- 数据加载 ---------- */
  function loadHealth() {
    return api("/health").then(function (r) {
      if (!r.ok) { S.health = null; setStatus(false, "服务未连接"); return; }
      S.health = r.data; var meta = r.data.meta || {};
      if (meta.name) { $("#brandName").textContent = meta.name; document.title = meta.name + " · Token 计费大模型中转站"; }
      var ups = (r.data.upstreams || []).filter(function (u) { return u.enabled && (u.has_key || u.configured); });
      setStatus(!!r.data.ok, ups.length ? "上游在线 · " + ups.map(function (u) { return provName(u.name); }).join(" / ") : "暂无可用上游");
      if (S.view === "overview" || S.view === "status" || S.view === "models") renderCurrent();
    });
  }
  function setStatus(ok, text) { var p = $("#sideStatus .dot"); if (p) p.className = "dot " + (ok ? "ok" : "err"); var t = $("#sideStatusText"); if (t) t.textContent = text; }
  function loadMe() {
    if (!loggedIn()) return Promise.resolve();
    return api("/auth/me").then(function (r) {
      if (r.ok) { S.me = r.data; S.user = r.data.username || S.user; S.email = r.data.email || S.email; if (r.data.balance != null) S.balance = Number(r.data.balance); store.setRaw("proxy_user", S.user); store.setRaw("proxy_email", S.email); applyAuthUI(); }
      else if (r.status === 401) authExpired();
    });
  }
  function loadBalance() {
    if (!loggedIn()) return Promise.resolve();
    return api("/auth/balance").then(function (r) {
      if (r.ok) {
        S.balance = Number(r.data.balance || 0); S.binfo = r.data; applyAuthUI();
        if (S.view === "wallet" || S.view === "overview") renderCurrent();
      } else if (r.status === 401) authExpired();
    });
  }
  function loadModels() {
    return Promise.all([api("/v1/catalog"), api("/v1/models")]).then(function (rs) {
      if (rs[0].ok && Array.isArray(rs[0].data.data)) S.catalog = rs[0].data.data;
      if (rs[1].ok && Array.isArray(rs[1].data.data)) S.models = rs[1].data.data;
      var s = activeSession ? activeSession() : null;
      if (s && !s.model) { s.model = defaultChatModel(); }
      if (S.view === "overview" || S.view === "models" || S.view === "chat" || S.view === "docs" || S.view === "status") renderCurrent();
    });
  }
  function loadKeys() {
    if (!loggedIn()) return Promise.resolve();
    return api("/auth/keys").then(function (r) {
      if (r.ok) S.keys = Array.isArray(r.data) ? r.data : [];
      else if (r.status === 401) return authExpired();
      if (S.view === "keys" || S.view === "overview") renderCurrent();
    });
  }
  function loadUsage(force) {
    if (!loggedIn()) return Promise.resolve();
    if (S.loading.usage && !force) return Promise.resolve();
    S.loading.usage = true;
    var q = "/auth/usage?limit=120&days=" + S.usageDays + (S.usageModel ? "&model=" + encodeURIComponent(S.usageModel) : "");
    return Promise.all([api(q), api("/auth/usage/summary?days=" + S.usageDays)]).then(function (rs) {
      S.loading.usage = false;
      if (rs[0].status === 401 || rs[1].status === 401) return authExpired();
      if (rs[0].ok && Array.isArray(rs[0].data)) S.usage = rs[0].data;
      if (rs[1].ok) S.summary = rs[1].data;
      if (S.view === "usage" || S.view === "overview" || S.view === "keys") renderCurrent();
    }, function () { S.loading.usage = false; });
  }
  function loadWallet() {
    if (!loggedIn()) return Promise.resolve();
    return Promise.all([api("/auth/balance"), api("/auth/transactions?limit=80"), api("/auth/referral")]).then(function (rs) {
      if (rs[0].status === 401) return authExpired();
      if (rs[0].ok) { S.balance = Number(rs[0].data.balance || 0); S.binfo = rs[0].data; applyAuthUI(); }
      if (rs[1].ok && Array.isArray(rs[1].data)) S.tx = rs[1].data;
      if (rs[2].ok) S.referral = rs[2].data;
      if (S.view === "wallet") renderCurrent();
    });
  }

  /* ---------- 路由 ---------- */
  var META = {
    overview: ["总览", "一个 Key，调用全部模型"],
    models: ["模型广场", "按线路、能力和关键词筛选最合适的模型"],
    chat: ["在线对话", "流式输出 · 多会话本地保存 · 切换模型不丢上下文"],
    keys: ["API Key", "独立额度、有效期与模型白名单；登录不再轮换已有 Key"],
    usage: ["用量统计", "按日、模型、Key、接口、线路拆分，可导出 CSV"],
    wallet: ["额度中心", "每日签到、连续天数、兑换码、邀请奖励与流水"],
    docs: ["接入文档", "OpenAI / Anthropic 双协议，12 个常用客户端预设"],
    status: ["服务状态", "上游线路实时探测与管理入口"],
    admin: ["管理后台", "用户、兑换码、计费、趋势与系统设置"]
  };
  function showView(name, opts) {
    opts = opts || {};
    if (!META[name]) name = "overview";
    S.view = name;
    $$(".view").forEach(function (v) { v.classList.toggle("active", v.id === "view-" + name); });
    $$("#nav .nav-item").forEach(function (b) { b.classList.toggle("active", b.dataset.view === name); });
    $$("#embedNav button").forEach(function (b) { b.classList.toggle("on", b.dataset.view === name); });
    $$("#bottomNav button").forEach(function (b) { b.classList.toggle("on", b.dataset.view === name); });
    $("#pageTitle").textContent = META[name][0]; $("#pageSub").textContent = META[name][1];
    if (!EMBED && opts.sync !== false) { try { history.replaceState(null, "", "#/" + name); } catch (e) {} }
    closeSide();
    renderCurrent();
    if (opts.scroll !== false) window.scrollTo(0, 0);
    if (loggedIn()) {
      if (name === "usage") { S._loadedUsageDays = S.usageDays; loadUsage(true); }
      if (name === "wallet" && !S.binfo) loadWallet();
      if (name === "keys" && !S.keys.length) loadKeys();
      if (name === "overview" && !S.summary) loadUsage();
      if (name === "chat") { var s = activeSession(); if (s && !s.model) { s.model = defaultChatModel(); saveChat(); renderChat(); } }
    }
    if (name === "status" && !S.probe && !S.probeLoading) runProbe();
  }
  function renderCurrent() {
    var v = S.view;
    if (v === "overview") renderOverview();
    else if (v === "models") renderModels();
    else if (v === "chat") renderChat();
    else if (v === "keys") renderKeys();
    else if (v === "usage") renderUsage();
    else if (v === "wallet") renderWallet();
    else if (v === "docs") renderDocs();
    else if (v === "status") renderStatus();
    else if (v === "admin") renderAdmin();
  }

  /* ---------- 总览 ---------- */
  function modelDesc(m) {
    var d = m.description || "";
    if (d && d !== "品牌路由模型" && d !== "上游原始模型，可直接以该 ID 调用") return d;
    var bits = [];
    (m.tags || []).forEach(function (t) {
      if (t === "reasoning") bits.push("擅长复杂推理与多步分析，适合难题拆解、方案验证与严谨问答");
      else if (t === "coding") bits.push("偏向代码生成、调试与重构，适合编程任务");
      else if (t === "vision") bits.push("支持图片理解，可处理截图、图表与文档图片");
      else if (t === "fast") bits.push("响应轻快、延迟低，适合日常对话与批量处理");
      else if (t === "general") bits.push("通用能力均衡，适合写作、总结与知识问答");
    });
    if (!bits.length) bits.push(m.is_alias === false ? "上游原始模型，可直接以该模型 ID 调用" : "通用对话模型，可直接以该 ID 调用");
    return (m.provider_label || provName(m.provider)) + " 线路 · " + bits.slice(0, 2).join("；") + "。";
  }
  function modelCardHtml(m) {
    var fav = S.favs.indexOf(m.id) >= 0;
    var st = m.status || "available";
    return '<div class="model-card" data-mid="' + esc(m.id) + '">' +
      '<div class="mc-top"><div class="grow"><b>' + esc(m.name || m.id) + '</b><div class="id">' + esc(m.id) + '</div></div>' +
      '<button class="fav-btn' + (fav ? " on" : "") + '" data-fav="' + esc(m.id) + '" title="' + (fav ? "取消收藏" : "收藏模型") + '" aria-label="收藏">' + ico("star") + '</button></div>' +
      '<div class="desc">' + esc(modelDesc(m)) + '</div>' +
      '<div class="mc-tags">' + tagsHtml(m.tags) + (st !== "available" ? " " + statusBadge(st) : "") + '</div>' +
      '<div class="mc-foot"><span>' + providerDot(m.provider) + esc(m.provider_label || provName(m.provider)) + '</span><span class="price-inline">¥' + money(m.price_in, 3) + " / ¥" + money(m.price_out, 3) + "</span></div></div>";
  }
  function bindModelCards(root) {
    $$(".model-card", root).forEach(function (c) {
      c.onclick = function (e) {
        var f = e.target.closest("[data-fav]");
        if (f) { e.stopPropagation(); toggleFav(f.dataset.fav); return; }
        showModelDetail(c.dataset.mid);
      };
    });
  }
  function toggleFav(id) {
    var i = S.favs.indexOf(id);
    if (i >= 0) { S.favs.splice(i, 1); toast("已取消收藏"); } else { S.favs.push(id); toast("已收藏模型", "ok"); }
    store.set("xkb_fav_models", S.favs);
    renderCurrent();
  }
  function showModelDetail(id) {
    var m = S.catalog.filter(function (x) { return x.id === id; })[0] || S.models.filter(function (x) { return x.id === id; })[0];
    if (!m) return;
    var fav = S.favs.indexOf(id) >= 0;
    var caps = m.capabilities || {};
    $("#dialogCard").innerHTML = '<button class="icon-btn modal-x" data-close="dialogModal" aria-label="关闭">✕</button>' +
      '<div class="row gap wrap" style="padding-right:30px"><h2 style="margin:0;font-size:19px">' + esc(m.name || m.id) + "</h2>" + statusBadge(m.status || "available") + '<span class="badge">' + (m.is_alias === false ? "原始模型" : "品牌路由") + "</span></div>" +
      '<p class="mono faint small" style="margin:5px 0 12px;word-break:break-all">' + esc(m.id) + "</p>" +
      '<p class="muted" style="margin:0 0 12px">' + esc(modelDesc(m)) + "</p>" +
      '<div class="tbl-wrap" style="margin:0 0 12px"><table class="tbl" style="min-width:0"><tbody>' +
      '<tr><th>线路</th><td>' + providerDot(m.provider) + esc(m.provider_label || provName(m.provider)) + "</td></tr>" +
      (m.upstream_model ? '<tr><th>上游模型</th><td class="mono" style="white-space:normal">' + esc(m.upstream_model) + "</td></tr>" : "") +
      '<tr><th>计费（每千 Token）</th><td>输入 ¥' + money(m.price_in, 3) + " · 输出 ¥" + money(m.price_out, 3) + "</td></tr>" +
      '<tr><th>能力</th><td>' + (tagsHtml(m.tags) || '<span class="muted">通用对话</span>') + "</td></tr>" +
      '<tr><th>接口能力</th><td>' + (caps.chat !== false ? "对话" : "") + (caps.stream ? " · 流式" : "") + (caps.reasoning ? " · 推理" : "") + (caps.vision ? " · 视觉" : "") + "</td></tr>" +
      "</tbody></table></div>" +
      '<div class="row gap wrap"><button class="btn primary" id="mdChat">用此模型对话</button><button class="btn" id="mdCopy">复制模型 ID</button><button class="btn ghost" id="mdFav">' + (fav ? "取消收藏" : "收藏模型") + "</button></div>";
    openModal("dialogModal");
    $("#mdChat").onclick = function () {
      closeModal("dialogModal");
      if (!loggedIn()) { showView("chat"); showAuth("login", "登录后即可在线对话"); return; }
      var s = activeSession(); if (!s || s.msgs.length) s = newSession();
      s.model = m.id; saveChat(); showView("chat"); renderChat();
    };
    $("#mdCopy").onclick = function () { copy(m.id, "模型 ID 已复制"); };
    $("#mdFav").onclick = function () { closeModal("dialogModal"); toggleFav(m.id); };
  }
  function renderOverview() {
    var el = $("#view-overview"); if (!el) return;
    var meta = (S.health && S.health.meta) || {}; var ups = (S.health && S.health.upstreams) || [];
    var pretty = S.catalog.filter(function (m) { return m.is_alias !== false; });
    if (!pretty.length) pretty = S.catalog.slice();
    var okModels = S.catalog.filter(function (m) { return m.status !== "unavailable"; }).length;
    var sampleModel = (S.catalog.filter(function (m) { return m.status !== "unavailable"; })[0] || { id: "xkb-gpt-5" }).id;
    var base = CFG.BASE || location.origin; var apiBase = base + CFG.PREFIX;
    var html = "";
    if (meta.announcement && S._annDismissed !== meta.announcement) {
      html += '<div class="notice" id="annBox">' + ico("info") + '<b>公告</b><span class="grow">' + esc(meta.announcement) + '</span><button class="icon-btn" id="annClose" style="width:26px;height:26px;border:0;background:none" aria-label="关闭公告">' + ico("x") + "</button></div>";
    }
    html += '<div class="hero"><div class="hero-grid"><div>' +
      '<span class="eyebrow"><span class="dot ' + (S.health && S.health.ok ? "ok" : "err") + '"></span>' + (S.health && S.health.ok ? "SERVICE ONLINE" : "CONNECTING") + " · v" + esc((S.health && S.health.version) || "2.0.0") + " · " + ups.filter(function (u) { return u.has_key || u.configured; }).length + ' UPSTREAMS</span>' +
      "<h2>" + (loggedIn() ? "欢迎回来，" + esc(S.user) + "。<br>今天想用 <em>哪个模型</em>？" : "一个 Key，<br>接通 <em>全部主流模型</em>。") + "</h2>" +
      '<p class="lede">' + esc(meta.tagline || "聚合 NVIDIA、AMD Radeon 与本机 DSH 线路，兼容 OpenAI 与 Anthropic 协议。按 Token 明码标价，每一次调用都有据可查。") + "</p>" +
      '<div class="hero-actions">' +
      (loggedIn() ? '<button class="btn primary" data-go="chat">' + ico("chat") + '开始对话</button><button class="btn" data-go="keys">' + ico("key") + '新建 API Key</button><button class="btn ghost" data-go="models">浏览模型广场 ' + ico("arrow") + "</button>"
        : '<button class="btn primary" id="heroReg">' + ico("zap") + '免费注册 · 领取额度</button><button class="btn" id="heroLogin">已有账号，登录</button><button class="btn ghost" data-go="models">先看看模型</button>') +
      "</div>" +
      '<div class="hero-stats"><div><b>' + pretty.length + '</b><small>品牌路由模型</small></div><div><b>' + okModels + '</b><small>当前可用模型</small></div><div><b class="hs-price">¥' + money(meta.price_in != null ? meta.price_in : 0.002, 3) + " / ¥" + money(meta.price_out != null ? meta.price_out : 0.008, 3) + '</b><small>输入 / 输出 · 千 Token</small></div><div><b>¥' + money(meta.daily_checkin_amount != null ? meta.daily_checkin_amount : 1) + '</b><small>每日签到额度</small></div></div>' +
      '</div><div class="terminal"><div class="terminal-head"><span class="tdots"><i></i><i></i><i></i></span> QUICKSTART · ' + esc(base.replace(/^https?:\/\//, "")) + '</div><div class="terminal-body">' +
      '<span class="tl c"># 一条命令，跑通第一条请求</span>' +
      '<span class="tl"><span class="k">curl</span> ' + esc(apiBase) + '/v1/chat/completions \\</span>' +
      '<span class="tl">  -H <span class="s">"Authorization: Bearer sk_proxy_…"</span> \\</span>' +
      '<span class="tl">  -H <span class="s">"Content-Type: application/json"</span> \\</span>' +
      '<span class="tl">  -d <span class="s">\'{"model":"' + esc(sampleModel) + '","messages":[{"role":"user","content":"你好"}]}\'</span></span>' +
      '<span class="tl c"># 响应头带 X-Upstream / X-Cost / X-Balance-Remaining</span>' +
      '<span class="tl"><span class="y">→</span> OpenAI 兼容 <span class="c">·</span> Anthropic <span class="c">/v1/messages</span> <span class="c">·</span> 流式 SSE</span>' +
      '</div><div class="terminal-foot"><span class="signal-bars"><i></i><i></i><i></i></span> 双协议接入 · 透明计费 · 单 Key 多模型</div></div></div></div>';

    if (loggedIn()) {
      var b = S.binfo || {};
      var sm = S.summary;
      html += '<div class="grid g4">' +
        statCard("账户余额", "¥" + money(S.balance), "签到 / 兑换 / 邀请均可增加额度", true) +
        statCard("连续签到", (b.checkin_streak || 0) + " 天", "本月已签 " + (b.checkin_month_count || 0) + " 天 · 每日 +¥" + money(b.daily_checkin_amount != null ? b.daily_checkin_amount : meta.daily_checkin_amount)) +
        statCard("近 30 天请求", sm ? num(sm.total_requests) : "—", sm ? "成功 " + num(sm.success_requests) + " · 活跃 " + num(sm.active_days) + " 天" : "加载中…") +
        statCard("近 30 天花费", "¥" + money(sm ? sm.total_cost : 0, 4), sm ? "消耗 " + num(sm.total_tokens) + " tokens" : "加载中…") +
        "</div>";
      html += '<div class="quick-grid">' +
        '<button class="quick-card" data-go="chat"><span class="qi">' + ico("chat") + '</span><span><b>继续对话</b><small>流式输出 · 多会话</small></span></button>' +
        '<button class="quick-card" data-go="keys"><span class="qi">' + ico("key") + '</span><span><b>管理 API Key</b><small>' + S.keys.length + ' 把 · 支持无感轮换</small></span></button>' +
        '<button class="quick-card" data-go="usage"><span class="qi">' + ico("chart") + '</span><span><b>查看用量</b><small>按模型 / Key 拆分</small></span></button>' +
        '<button class="quick-card" data-go="wallet"><span class="qi">' + ico("gift") + '</span><span><b>' + (b.signed_in_today ? "今日已签到" : "去签到领额度") + '</b><small>连续 ' + (b.checkin_streak || 0) + ' 天 · 邀请再得奖励</small></span></button>' +
        "</div>";
    } else {
      html += '<div class="grid g3">' +
        '<div class="feature-card"><div class="fi">' + ico("link") + '</div><b>OpenAI + Anthropic 双协议</b><p>同一把 Key 同时兼容 /v1/chat/completions 与 /v1/messages。Cherry Studio、Chatbox、Cursor、Claude Code 等客户端改个地址就能用。</p></div>' +
        '<div class="feature-card"><div class="fi">' + ico("pulse") + '</div><b>多上游自动容灾</b><p>NVIDIA、AMD Radeon、本机 DSH 网关统一调度，上游临时故障自动切换；响应头直接告诉你实际线路和本次费用。</p></div>' +
        '<div class="feature-card"><div class="fi">' + ico("receipt") + '</div><b>透明计费与硬限额</b><p>输入输出分开计价，单次最低扣费可查；每个 Key 可独立设置额度上限、有效期与模型白名单，余额不足不发上游。</p></div>' +
        "</div>";
      html += '<div class="section-head"><div><div class="section-kicker">HOW IT WORKS</div><h2>接入只需三步</h2><p>从注册到跑通第一条请求，通常不到两分钟</p></div></div><div class="grid g3">' +
        '<div class="feature-card"><div class="step-num">STEP 01</div><b style="display:block;margin-top:6px">注册并领取 Key</b><p>注册即送 ¥' + money(meta.new_user_bonus != null ? meta.new_user_bonus : 2) + ' 体验额度；注册时创建默认 Key，也可以按用途创建多把 Key 分别限额。</p></div>' +
        '<div class="feature-card"><div class="step-num">STEP 02</div><b style="display:block;margin-top:6px">替换 Base URL</b><p>把客户端 API 地址改为 <span class="mono">' + esc(apiBase) + '/v1</span>，填入 <span class="mono">sk_proxy_…</span>。不想配客户端？登录后直接用「在线对话」。</p></div>' +
        '<div class="feature-card"><div class="step-num">STEP 03</div><b style="display:block;margin-top:6px">挑一个模型调用</b><p>去「模型广场」按标签筛选，或者打开「接入文档」按 12 个客户端预设一步步填。每次调用都有用量与费用记录。</p></div>' +
        "</div>";
    }
    html += '<div class="section-head"><div><div class="section-kicker">MODELS</div><h2>精选模型</h2><p>按能力标签快速挑选，点开查看线路、价格与说明</p></div><button class="btn sm ghost" data-go="models">查看全部 ' + pretty.length + " 个 " + ico("arrow") + "</button></div>";
    html += '<div class="model-grid">' + pretty.slice(0, 8).map(modelCardHtml).join("") + "</div>";
    html += '<div class="section-head"><div><div class="section-kicker">UPSTREAMS</div><h2>上游线路</h2><p>实际可用性以「服务状态」探测结果为准</p></div><button class="btn sm ghost" data-go="status">查看详细状态 ' + ico("arrow") + '</button></div>';
    html += '<div class="status-grid">' + (ups.length ? ups.map(function (u) {
      var good = u.has_key && u.enabled;
      return '<div class="up-card"><div class="uc-head"><h4>' + providerDot(u.name) + esc(provName(u.name)) + '</h4><span class="badge ' + (good ? "ok" : "err") + '">' + (good ? "已配置" : "未配置") + '</span></div><p class="muted small">' + (u.model_count || 0) + " 个模型 · " + esc(String(u.base_url || "").replace(/^https?:\/\//, "")) + "</p></div>";
    }).join("") : '<div class="empty" style="grid-column:1/-1">暂无上游信息</div>') + "</div>";
    el.innerHTML = html;
    var ann = $("#annClose");
    if (ann) ann.onclick = function () { S._annDismissed = meta.announcement; store.setRaw("xkb_ann_hidden", meta.announcement); var box = $("#annBox"); if (box) box.remove(); };
    bindModelCards(el);
    var hr = $("#heroReg"); if (hr) hr.onclick = function () { showAuth("register"); };
    var hl = $("#heroLogin"); if (hl) hl.onclick = function () { showAuth("login"); };
  }

  /* ---------- 模型广场 ---------- */
  function renderModels() {
    var el = $("#view-models"); if (!el) return;
    var f = S.modelFilter;
    var providers = [];
    S.catalog.forEach(function (m) { if (m.provider && providers.indexOf(m.provider) < 0) providers.push(m.provider); });
    var list = S.catalog.filter(function (m) {
      if (f.provider && m.provider !== f.provider) return false;
      if (f.tag && (m.tags || []).indexOf(f.tag) < 0) return false;
      if (f.favOnly && S.favs.indexOf(m.id) < 0) return false;
      if (f.q) { var q = f.q.toLowerCase(); if ((m.id + " " + (m.name || "") + " " + (m.upstream_model || "") + " " + (m.provider_label || "")).toLowerCase().indexOf(q) < 0) return false; }
      return true;
    });
    var html = '<div class="toolbar"><div class="search">' + ico("search") + '<input class="input" id="mfQ" placeholder="搜索模型名、ID 或上游模型…" value="' + esc(f.q) + '"></div>' +
      '<select id="mfProv" aria-label="按线路筛选"><option value="">全部线路</option>' + providers.map(function (p) { return '<option value="' + esc(p) + '"' + (f.provider === p ? " selected" : "") + ">" + esc(provName(p)) + "</option>"; }).join("") + "</select>" +
      '<button class="btn sm ghost" id="mfFav" style="' + (f.favOnly ? "border-color:var(--brand);color:var(--brand)" : "") + '">' + ico("star") + " 只看收藏</button>" +
      '<button class="btn sm ghost" id="mfClear">重置</button><span class="badge" style="margin-left:auto">共 ' + list.length + " 个</span></div>";
    html += '<div class="chips mb" id="mfTags"><button class="chip-btn' + (!f.tag ? " on" : "") + '" data-tag="">全部能力</button>' + Object.keys(TAG).map(function (t) {
      var cnt = S.catalog.filter(function (m) { return (m.tags || []).indexOf(t) >= 0; }).length;
      return '<button class="chip-btn' + (f.tag === t ? " on" : "") + '" data-tag="' + t + '">' + TAG[t] + " · " + cnt + "</button>";
    }).join("") + "</div>";
    html += list.length ? '<div class="model-grid">' + list.map(modelCardHtml).join("") + "</div>" : emptyHtml("没有匹配的模型", "换个关键词、清除筛选条件，或取消「只看收藏」再试试", "box");
    el.innerHTML = html;
    var q = $("#mfQ");
    q.oninput = function () {
      f.q = q.value; var pos = q.selectionStart; renderModels(); var nq = $("#mfQ"); if (nq) { nq.focus(); try { nq.setSelectionRange(pos, pos); } catch (e) {} }
    };
    $("#mfProv").onchange = function () { f.provider = this.value; renderModels(); };
    $("#mfFav").onclick = function () { f.favOnly = !f.favOnly; renderModels(); };
    $("#mfClear").onclick = function () { S.modelFilter = { q: "", provider: "", tag: "", favOnly: false }; renderModels(); };
    $$("#mfTags [data-tag]", el).forEach(function (b) { b.onclick = function () { f.tag = b.dataset.tag; renderModels(); }; });
    bindModelCards(el);
  }

  /* ---------- 在线对话 ---------- */
  function modelOptionsHtml(selected) {
    var list = S.models.filter(function (m) { return m.status !== "unavailable"; });
    var seen = {};
    var opts = "";
    if (selected && !list.some(function (m) { return m.id === selected; })) opts += '<option value="' + esc(selected) + '">' + esc(selected) + "（当前）</option>";
    list.forEach(function (m) {
      if (seen[m.id]) return; seen[m.id] = 1;
      opts += '<option value="' + esc(m.id) + '"' + (m.id === selected ? " selected" : "") + ">" + esc((m.name ? m.name + " · " : "") + m.id) + "</option>";
    });
    return opts || '<option value="">模型加载中…</option>';
  }
  function scheduleChatRender(s) {
    if (S._chatRAF) return;
    S._chatRAF = requestAnimationFrame(function () { S._chatRAF = 0; if (S.view === "chat") { var cur = activeSession(); if (cur && cur.id === s.id) renderMessages(); } });
  }
  function setChatSending(on) {
    var b = $("#chatSend"); if (!b) return;
    b.className = "btn send " + (on ? "danger" : "primary");
    b.innerHTML = on ? ico("stop") + "停止" : ico("send") + "发送";
    b.title = on ? "停止生成" : "发送消息（Enter）";
  }
  function renderChat() {
    var el = $("#view-chat"); if (!el) return;
    if (!loggedIn()) { el.innerHTML = loginCta("登录后即可在线对话", "对话经中转站流式转发，上下文只保存在你的浏览器里。"); return; }
    var s = activeSession(); if (!s) s = newSession();
    if (!s.model) { s.model = defaultChatModel(); saveChat(); }
    var p = S.chat.params;
    var sessHtml = S.chat.sessions.map(function (x) {
      return '<div class="sess-item' + (x.id === S.chat.activeId ? " on" : "") + '" data-sid="' + x.id + '"><div class="grow"><div class="st">' + esc(x.title || "新对话") + '</div><small>' + esc(x.model || "未选模型") + " · " + x.msgs.length + ' 条</small></div><button class="sess-del" data-sdel="' + x.id + '" title="删除对话" aria-label="删除对话">' + ico("trash") + "</button></div>";
    }).join("");
    el.innerHTML = '<div class="chat-layout" id="chatLayout">' +
      '<aside class="chat-sessions"><div class="cs-head"><b>对话列表</b><button class="btn xs primary" id="chatNew">' + ico("plus") + '新建</button></div><div class="cs-list">' + (sessHtml || "") + '</div><div class="cs-foot">仅保存在本机浏览器 · 共 ' + S.chat.sessions.length + ' 个对话</div></aside>' +
      '<div class="card chat-card"><div class="chat-head">' +
      '<button class="btn sm ghost session-toggle" id="chatToggle" title="对话列表">' + ico("history") + "历史</button>" +
      '<select id="chatModel" aria-label="选择模型">' + modelOptionsHtml(s.model) + "</select>" +
      '<button class="btn sm ghost" id="chatParamsBtn" title="生成参数">' + ico("sliders") + '参数</button><span class="grow"></span>' +
      '<button class="btn sm ghost" id="chatClear" title="清空当前对话">' + ico("trash") + '清空</button></div>' +
      '<div class="chat-body" id="chatBody"></div>' +
      '<div class="composer"><textarea id="chatInput" rows="1" placeholder="' + (window.innerWidth <= 720 ? "输入消息…（Enter 发送）" : "输入消息…（Enter 发送，Shift+Enter 换行）") + '"></textarea><button class="btn primary send" id="chatSend">' + ico("send") + '发送</button></div>' +
      '<div class="composer-tip"><span>模型 <b class="mono">' + esc(s.model) + "</b> · 温度 " + p.temp + (p.effort ? " · 思考 " + esc(p.effort) : "") + (p.sys ? " · 已设系统提示词" : "") + '</span><span>对话只保存在此浏览器 · 每次请求按 Token 计费</span></div>' +
      "</div></div>";
    var sel = $("#chatModel"); if (!sel.value) sel.value = s.model;
    sel.onchange = function () { s.model = this.value; s.updatedAt = Date.now(); saveChat(); renderChat(); };
    $("#chatParamsBtn").onclick = openChatParams;
    $("#chatToggle").onclick = function () { var l = $("#chatLayout"); if (l) l.classList.toggle("show-sessions"); };
    $("#chatNew").onclick = function () {
      var cur = activeSession();
      if (cur && !cur.msgs.length) { var inp = $("#chatInput"); if (inp) inp.focus(); return; }
      newSession(); renderChat(); setTimeout(function () { var i = $("#chatInput"); if (i) i.focus(); }, 30);
    };
    $$(".sess-item", el).forEach(function (item) {
      item.onclick = function (e) {
        if (e.target.closest("[data-sdel]")) return;
        if (S.streaming) { toast("正在生成中，请先停止或等待完成", "err"); return; }
        S.chat.activeId = item.dataset.sid; saveChat(); renderChat();
      };
    });
    $$("[data-sdel]", el).forEach(function (b) {
      b.onclick = function (e) {
        e.stopPropagation(); var sid = b.dataset.sdel;
        var target = S.chat.sessions.filter(function (x) { return x.id === sid; })[0]; if (!target) return;
        confirmDialog("删除这个对话？", "「" + esc(target.title || "新对话") + "」中的 " + target.msgs.length + " 条消息将从本机删除，无法恢复。", "删除", function () {
          if (S.streaming && S.chat.activeId === sid && S.abort) { try { S.abort.abort(); } catch (err) {} }
          S.chat.sessions = S.chat.sessions.filter(function (x) { return x.id !== sid; });
          if (S.chat.activeId === sid) S.chat.activeId = S.chat.sessions.length ? S.chat.sessions[0].id : "";
          if (!S.chat.sessions.length) newSession(); else saveChat();
          renderChat();
        }, true);
      };
    });
    $("#chatClear").onclick = function () {
      if (!s.msgs.length) { toast("当前对话已经是空的"); return; }
      confirmDialog("清空当前对话？", "会删除当前对话中的全部消息，但保留对话本身与所选模型。", "清空", function () {
        if (S.streaming && S.abort) { try { S.abort.abort(); } catch (err) {} }
        s.msgs = []; s.title = "新对话"; s.updatedAt = Date.now(); saveChat(); renderChat();
      }, true);
    };
    var input = $("#chatInput"); if (!input) return;
    input.oninput = function () { this.style.height = "auto"; this.style.height = Math.min(this.scrollHeight, 150) + "px"; };
    input.onkeydown = function (e) { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (S.streaming) return; sendChat(); } };
    $("#chatSend").onclick = function () { if (S.streaming) { if (S.abort) try { S.abort.abort(); } catch (err) {} } else sendChat(); };
    if (S.streaming) setChatSending(true);
    renderMessages();
  }
  function renderMessages() {
    var body = $("#chatBody"); if (!body) return;
    var s = activeSession(); if (!s) return;
    if (!s.msgs.length) {
      body.innerHTML = '<div class="empty-chat"><div class="ec-logo">K</div><b>有什么可以帮你？</b><p class="muted small">当前模型：<span class="mono">' + esc(s.model || "未选择") + '</span> · 对话只保存在本机浏览器</p><div class="sug">' +
        '<button data-sug="用三句话解释什么是大模型中转站，以及它能帮我做什么">用三句话解释什么是大模型中转站</button>' +
        '<button data-sug="帮我写一个 Python 脚本，读取 CSV 并统计每个城市的平均分">用 Python 写一个 CSV 统计脚本</button>' +
        '<button data-sug="把下面这段话润色得更简洁专业：我们打算在下周开会讨论新的方案。">润色一段文字</button>' +
        '<button data-sug="用表格对比 REST 和 GraphQL 的优缺点，并给出选型建议">对比 REST 与 GraphQL</button></div></div>';
      $$("[data-sug]", body).forEach(function (b) { b.onclick = function () { var inp = $("#chatInput"); if (inp) { inp.value = b.dataset.sug; sendChat(); } }; });
      return;
    }
    body.innerHTML = s.msgs.map(function (m, i) {
      var isA = m.role === "assistant";
      var content = isA ? (m.content ? md(m.content) : (m.pending ? '<span class="spinner"></span> 正在思考…' : "")) : esc(m.content).replace(/\n/g, "<br>");
      var think = isA && m.thinking ? '<details class="reasoning"><summary>思考过程 · ' + m.thinking.length + ' 字</summary><div>' + esc(m.thinking) + "</div></details>" : "";
      var err = m.error ? '<div class="small" style="color:var(--err);margin-top:6px">' + esc(m.error) + "</div>" : "";
      var meta = "";
      if (isA && !m.pending) {
        var bits = [];
        if (m.model) bits.push('<span class="mono">' + esc(m.model) + "</span>");
        if (m.latency) bits.push((m.latency / 1000).toFixed(1) + "s");
        if (m.tokens) bits.push(m.tokens + " tokens");
        var lastA = i === s.msgs.length - 1;
        if (m.content) bits.push('<button data-copy-msg="' + i + '">复制</button>');
        if (lastA && !S.streaming) bits.push('<button data-regen="' + i + '">重新生成</button>');
        meta = '<div class="msg-meta">' + bits.join(" · ") + "</div>";
      }
      return '<div class="msg ' + m.role + '"><div class="av">' + (m.role === "user" ? "我" : "K") + '</div><div class="msg-wrap"><div class="bubble">' + think + content + err + "</div>" + meta + "</div></div>";
    }).join("");
    body.scrollTop = body.scrollHeight;
    $$(".code-copy", body).forEach(function (b) {
      b.onclick = function () { var c = b.parentNode.querySelector("code"); if (c) copy(c.textContent, "代码已复制"); };
    });
    $$("[data-copy-msg]", body).forEach(function (b) { b.onclick = function () { var m = s.msgs[Number(b.dataset.copyMsg)]; if (m) copy(m.content, "已复制回复"); }; });
    $$("[data-regen]", body).forEach(function (b) { b.onclick = function () { if (!S.streaming) sendChat(null, Number(b.dataset.regen)); }; });
  }
  function openChatParams() {
    var p = S.chat.params;
    $("#dialogCard").innerHTML = '<button class="icon-btn modal-x" data-close="dialogModal" aria-label="关闭">✕</button><h2 style="margin:0 0 4px;font-size:17px">生成参数</h2><p class="small muted" style="margin:0 0 12px">只影响之后发送的消息，修改即时生效。</p>' +
      '<div class="chat-params"><div class="param"><div class="param-row"><span>温度 <span class="mono" id="cpTempVal">' + p.temp + '</span></span><span class="tiny faint">越低越稳定，越高越发散</span></div><input type="range" id="cpTemp" min="0" max="1.5" step="0.1" value="' + p.temp + '"></div>' +
      '<label class="param">思考强度<select id="cpEffort"><option value="">默认（不传）</option><option value="low">low · 快速思考</option><option value="medium">medium · 平衡</option><option value="high">high · 深度思考</option></select></label>' +
      '<label class="param">系统提示词（可选）<textarea id="cpSys" rows="4" placeholder="例如：你是一位严谨的论文审稿人，回答要给出处与风险提示。">' + esc(p.sys || "") + "</textarea></label></div>" +
      '<div class="row gap wrap mt"><button class="btn primary" id="cpDone">完成</button><button class="btn ghost" id="cpReset">恢复默认</button></div>';
    $("#cpEffort").value = p.effort || "";
    $("#cpTemp").oninput = function () { p.temp = Number(this.value); $("#cpTempVal").textContent = this.value; saveChat(); };
    $("#cpEffort").onchange = function () { p.effort = this.value; saveChat(); };
    $("#cpSys").oninput = function () { p.sys = this.value; saveChat(); };
    $("#cpReset").onclick = function () { p.temp = 0.7; p.effort = ""; p.sys = ""; saveChat(); closeModal("dialogModal"); renderChat(); toast("已恢复默认参数"); };
    $("#cpDone").onclick = function () { closeModal("dialogModal"); renderChat(); };
    openModal("dialogModal");
  }
  function sendChat(textOverride, regenIndex) {
    if (S.streaming) return;
    var s = activeSession(); if (!s) s = newSession();
    var input = $("#chatInput");
    var text = textOverride != null ? String(textOverride) : (input ? input.value.trim() : "");
    if (regenIndex == null && !text) return;
    if (!s.model) { toast("请先选择模型", "err"); return; }
    if (regenIndex != null) {
      s.msgs.splice(regenIndex);
    } else {
      s.msgs.push({ role: "user", content: text });
      if (input) { input.value = ""; input.style.height = "auto"; }
    }
    var assistant = { role: "assistant", content: "", thinking: "", pending: true, model: s.model, error: "", latency: 0, tokens: 0 };
    s.msgs.push(assistant);
    s.title = titleFrom(s.msgs); s.updatedAt = Date.now();
    var idx = S.chat.sessions.indexOf(s); if (idx > 0) { S.chat.sessions.splice(idx, 1); S.chat.sessions.unshift(s); }
    saveChat(); renderChat();
    var p = S.chat.params;
    var msgs = [];
    if (p.sys && p.sys.trim()) msgs.push({ role: "system", content: p.sys.trim() });
    s.msgs.forEach(function (m) {
      if (m === assistant) return;
      if (m.role === "user" && m.content) msgs.push({ role: "user", content: m.content });
      else if (m.role === "assistant" && m.content && !m.error) msgs.push({ role: "assistant", content: m.content });
    });
    var payload = { model: s.model, messages: msgs, stream: true, temperature: Number(p.temp) };
    if (p.effort) payload.reasoning_effort = p.effort;
    S.streaming = true; S.abort = new AbortController(); setChatSending(true);
    var started = Date.now();
    fetch(API + "/v1/chat/completions", { method: "POST", headers: authHeaders(true), body: JSON.stringify(payload), signal: S.abort.signal }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (t) {
          var d; try { d = JSON.parse(t); } catch (e) { d = { raw: t }; }
          if (res.status === 401) { authExpired(); }
          throw new Error(errText(d, "请求失败（HTTP " + res.status + "）"));
        });
      }
      if (!res.body) {
        return res.json().then(function (obj) {
          var ch = (obj.choices || [])[0];
          if (ch && ch.message) { assistant.content = ch.message.content || ""; assistant.thinking = ch.message.reasoning_content || ""; }
          if (obj.usage) assistant.tokens = obj.usage.total_tokens || 0;
          assistant.pending = false; scheduleChatRender(s);
        });
      }
      var reader = res.body.getReader(), dec = new TextDecoder(), buf = "";
      function pump() {
        return reader.read().then(function (r) {
          if (r.done) return;
          buf += dec.decode(r.value, { stream: true });
          var lines = buf.split("\n"); buf = lines.pop();
          lines.forEach(function (line) {
            line = line.trim(); if (line.indexOf("data:") !== 0) return;
            var raw = line.slice(5).trim(); if (!raw || raw === "[DONE]") return;
            try {
              var obj = JSON.parse(raw);
              if (obj.error) { assistant.error = obj.error.message || "上游返回错误"; assistant.pending = false; return; }
              if (obj.usage && obj.usage.total_tokens) assistant.tokens = Number(obj.usage.total_tokens);
              var ch = (obj.choices || [])[0]; if (!ch) return;
              var dl = ch.delta || {};
              if (typeof dl.content === "string" && dl.content) { assistant.content += dl.content; assistant.pending = false; scheduleChatRender(s); }
              var th = dl.reasoning_content != null ? dl.reasoning_content : dl.reasoning;
              if (typeof th === "string" && th) { assistant.thinking = (assistant.thinking || "") + th; assistant.pending = false; scheduleChatRender(s); }
            } catch (e) {}
          });
          return pump();
        });
      }
      return pump();
    }).catch(function (e) {
      if (e && e.name === "AbortError") { if (!assistant.content && !assistant.thinking) assistant.error = "已停止生成"; }
      else if (!assistant.error) assistant.error = e && e.message ? e.message : "请求失败";
    }).then(function () {
      assistant.pending = false; if (assistant.content || assistant.thinking) assistant.latency = Date.now() - started;
      S.streaming = false; S.abort = null;
      s.updatedAt = Date.now(); saveChat();
      if (S.view === "chat") { setChatSending(false); renderMessages(); var inp = $("#chatInput"); if (inp) { inp.disabled = false; } }
      loadBalance(); loadUsage(true);
    });
  }

  /* ---------- API Key ---------- */
  function keyState(k) {
    var expired = k.expires_at && parseDate(k.expires_at) && parseDate(k.expires_at) < new Date();
    if (expired) return { label: "已过期", cls: "err", active: false };
    if (!k.is_active) return { label: "已停用", cls: "", active: false };
    return { label: "启用中", cls: "ok", active: true };
  }
  function showNewKey(key, title, desc) {
    S.recentKey = key || S.recentKey;
    $("#keyModalTitle").textContent = title || "API Key 创建成功";
    $("#keyModalDesc").textContent = desc || "明文只显示这一次，请立即复制并妥善保存；关闭后服务端只保存哈希，无法再次查看。";
    $("#newKeyValue").textContent = key || "";
    $("#copyNewKey").onclick = function () { copy(key || "", "API Key 已复制"); };
    openModal("keyModal");
  }
  function openKeyCreate() {
    if (!loggedIn()) { showAuth("login"); return; }
    var aliases = S.catalog.filter(function (m) { return m.is_alias !== false; });
    var checks = aliases.map(function (m) { return '<label class="check" style="display:flex;gap:6px;align-items:center;padding:5px 8px;border:1px solid var(--line);border-radius:8px;cursor:pointer;font-weight:500"><input type="checkbox" value="' + esc(m.id) + '" style="accent-color:var(--brand)"><span class="grow" style="min-width:0"><b style="display:block;font-size:12px">' + esc(m.name || m.id) + '</b><small class="mono faint" style="font-size:10px">' + esc(m.id) + "</small></span></label>"; }).join("");
    $("#dialogCard").innerHTML = '<button class="icon-btn modal-x" data-close="dialogModal" aria-label="关闭">✕</button><div class="modal-card wide" style="padding:0;border:0;background:none;box-shadow:none;max-height:none;width:auto">' +
      '<h2 style="margin:0 0 4px;font-size:18px">创建 API Key</h2><p class="small muted" style="margin:0 0 12px">每一把 Key 独立计费归属，可单独限额、设有效期与停用；明文只在创建时展示一次。</p>' +
      '<div class="form-grid"><label>名称<input class="input" id="nkName" placeholder="如 chatbox / claude-code / 毕设项目"></label><label>有效天数<input class="input" id="nkDays" type="number" min="1" placeholder="留空 = 永久有效"></label>' +
      '<label>额度上限（元）<input class="input" id="nkQuota" type="number" min="0" step="0.1" placeholder="留空 = 不限制"></label><label>快速模板<select id="nkTpl"><option value="">自定义</option><option value="7">体验 7 天 · 上限 ¥1</option><option value="30">日常 30 天 · 上限 ¥5</option><option value="0">长期项目 · 不限期不限额度</option></select></label></div>' +
      '<div style="margin-top:12px"><div class="row between"><label class="small muted" style="font-weight:600">允许调用的模型 <span class="faint">（都不勾选 = 不限制）</span></label><button type="button" class="link-btn" id="nkCheckAll" style="font-size:11px">全选</button></div>' +
      '<div id="nkModels" style="display:grid;grid-template-columns:1fr 1fr;gap:6px;max-height:190px;overflow:auto;margin-top:6px;padding-right:2px">' + (checks || '<span class="small muted">模型列表加载中，留空表示暂不限制模型</span>') + "</div></div>" +
      '<div class="row gap wrap mt"><button class="btn primary" id="nkCreate">' + ico("key") + '创建 Key</button><button class="btn" data-close="dialogModal">取消</button><span class="form-msg" id="nkMsg" style="margin:0"></span></div></div>';
    openModal("dialogModal");
    $("#nkTpl").onchange = function () {
      var v = this.value;
      if (v === "7") { $("#nkDays").value = 7; $("#nkQuota").value = 1; }
      else if (v === "30") { $("#nkDays").value = 30; $("#nkQuota").value = 5; }
      else if (v === "0") { $("#nkDays").value = ""; $("#nkQuota").value = ""; }
    };
    var allOn = false;
    $("#nkCheckAll").onclick = function () { allOn = !allOn; $$("#nkModels input").forEach(function (c) { c.checked = allOn; }); this.textContent = allOn ? "取消全选" : "全选"; };
    $("#nkCreate").onclick = function () {
      var body = { name: $("#nkName").value.trim() || "additional" };
      var d = $("#nkDays").value.trim(), q = $("#nkQuota").value.trim();
      if (d) body.expires_in_days = Number(d);
      if (q !== "") body.quota = Number(q);
      var picked = $$("#nkModels input:checked").map(function (c) { return c.value; });
      if (picked.length) body.allowed_models = picked.join(",");
      var btn = $("#nkCreate"); btn.disabled = true;
      api("/auth/keys", { body: body }).then(function (r) {
        btn.disabled = false;
        if (r.ok) { closeModal("dialogModal"); showNewKey(r.data.api_key, "API Key 已创建", "明文只显示这一次，请立即复制并妥善保存；关闭后服务端只保存哈希。"); loadKeys(); toast("API Key 已创建", "ok"); }
        else { var m = $("#nkMsg"); m.textContent = errText(r.data, "创建失败"); m.className = "form-msg err"; m.style.margin = "0"; }
      });
    };
  }
  function renderKeys() {
    var el = $("#view-keys"); if (!el) return;
    if (!loggedIn()) { el.innerHTML = loginCta("登录后管理 API Key", "支持多 Key、独立额度、有效期与模型白名单；登录不再轮换已有 Key。"); return; }
    var activeCount = S.keys.filter(function (k) { return keyState(k).active; }).length;
    var limited = S.keys.filter(function (k) { return k.quota != null; }).length;
    var html = '<div class="row between wrap gap mb"><div><div class="section-kicker">CREDENTIALS</div><h2 style="margin:0;font-size:18px">你的 API Key</h2><p class="small muted" style="margin:2px 0 0">明文永不落库；忘记明文时使用「轮换」，旧 Key 立即失效，名称 / 额度 / 有效期 / 白名单保持不变。</p></div><button class="btn primary" id="keyNewTop">' + ico("plus") + "新建 Key</button></div>";
    html += '<div class="notice">' + ico("shield") + '<b>已改进</b><span class="grow">在线会话使用独立令牌，不再把 API Key 当作登录凭据，因此重新登录不会轮换或作废你正在客户端里使用的 Key。</span></div>';
    html += '<div class="grid g4 mb">' + statCard("全部 Key", String(S.keys.length), "含已停用与已过期") + statCard("启用中", String(activeCount), "可用 Key 数量") + statCard("设置了额度上限", String(limited), "其余为不限额") + statCard("近 30 天花费", "¥" + money(S.summary ? S.summary.total_cost : 0, 4), "所有 Key 合计", true) + "</div>";
    if (!S.keys.length) {
      html += emptyHtml("还没有 API Key", "点击右上角「新建 Key」，按用途创建一把并设置额度与有效期。", "key", '<div style="margin-top:12px"><button class="btn primary" id="keyNewEmpty">' + ico("plus") + "创建第一把 Key</button></div>");
    } else {
      html += '<div class="key-grid">';
      S.keys.forEach(function (k) {
        var st = keyState(k);
        var usedPct = k.quota ? pct(Number(k.used || 0), Number(k.quota)) : 0;
        var models = String(k.allowed_models || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean);
        var modelText = models.length ? models.map(function (m) { return '<span class="badge teal mono" style="font-weight:600">' + esc(m) + "</span>"; }).join(" ") : '<span class="faint">不限制</span>';
        html += '<div class="key-item' + (st.active ? "" : " off") + '"><div class="ki-row"><div class="row gap wrap"><span class="key-prefix">' + esc(k.prefix || "sk_proxy_") + '••••••••</span><b style="font-size:14px">' + esc(k.name || "default") + '</b><span class="badge ' + st.cls + '">' + st.label + "</span></div>" +
          '<div class="ki-actions"><button class="btn sm ghost" data-rotate="' + k.id + '" title="重置明文，旧 Key 立即失效">' + ico("rotate") + '轮换</button><button class="btn sm ' + (st.active ? "ghost" : "") + '" data-toggle="' + k.id + '" data-on="' + (k.is_active ? "1" : "0") + '">' + ico("power") + (k.is_active ? "停用" : "启用") + '</button><button class="btn sm danger" data-del="' + k.id + '">' + ico("trash") + '删除</button></div></div>' +
          '<div class="ki-stats"><span>创建 <b>' + fmtTime(k.created_at) + '</b></span><span>到期 <b>' + (k.expires_at ? fmtTime(k.expires_at) : "永久有效") + '</b></span><span>最近使用 <b>' + (k.last_used ? fmtTime(k.last_used) : "尚未使用") + '</b></span><span>已用 <b>¥' + money(k.used, 4) + '</b>' + (k.quota != null ? " / 上限 ¥" + money(k.quota) : " · 不限额") + "</span></div>" +
          (k.quota != null ? '<div class="progress" title="已用 ' + usedPct.toFixed(1) + '%"><i style="width:' + usedPct.toFixed(1) + '%"></i></div>' : "") +
          '<div class="small muted">允许模型：' + modelText + "</div></div>";
      });
      html += "</div>";
    }
    el.innerHTML = html;
    var openNew = function () { openKeyCreate(); };
    if ($("#keyNewTop")) $("#keyNewTop").onclick = openNew;
    if ($("#keyNewEmpty")) $("#keyNewEmpty").onclick = openNew;
    $$("[data-rotate]", el).forEach(function (b) {
      b.onclick = function () {
        var kid = b.dataset.rotate, k = S.keys.filter(function (x) { return String(x.id) === kid; })[0];
        confirmDialog("轮换 API Key 明文？", "「" + esc(k ? k.name : kid) + "」的旧明文会<b>立即失效</b>，正在使用它的客户端需要换成新 Key；名称、额度、有效期与模型白名单保持不变。", "确认轮换", function () {
          return api("/auth/keys/" + kid + "/rotate", { method: "POST", body: {} }).then(function (r) {
            if (r.ok) { showNewKey(r.data.api_key, "API Key 已轮换", "旧 Key 已立即失效；这是新明文，只显示这一次，请立即更新到你的客户端。"); loadKeys(); toast("Key 已轮换", "ok"); }
            else toast(errText(r.data, "轮换失败"), "err");
          });
        }, true);
      };
    });
    $$("[data-toggle]", el).forEach(function (b) {
      b.onclick = function () {
        api("/auth/keys/" + b.dataset.toggle, { method: "PATCH", body: { is_active: b.dataset.on !== "1" } }).then(function (r) {
          if (r.ok) { toast(b.dataset.on === "1" ? "已停用该 Key" : "已启用该 Key", "ok"); loadKeys(); } else toast(errText(r.data), "err");
        });
      };
    });
    $$("[data-del]", el).forEach(function (b) {
      b.onclick = function () {
        var k = S.keys.filter(function (x) { return String(x.id) === b.dataset.del; })[0];
        confirmDialog("删除 API Key？", "「" + esc(k ? k.name : b.dataset.del) + "」将被永久删除，使用它的客户端会立即失效。若只是想换明文，建议用「轮换」而不是删除。", "删除 Key", function () {
          return api("/auth/keys/" + b.dataset.del, { method: "DELETE" }).then(function (r) {
            if (r.ok) { toast("已删除 Key"); loadKeys(); } else toast(errText(r.data), "err");
          });
        }, true);
      };
    });
  }

  /* ---------- 用量统计 ---------- */
  function exportUsageCsv() {
    if (!loggedIn()) { showAuth("login"); return; }
    var q = "/auth/usage/export?days=" + S.usageDays + (S.usageModel ? "&model=" + encodeURIComponent(S.usageModel) : "");
    var btn = $("#exportCsv"); if (btn) btn.disabled = true;
    api(q, { raw: true }).then(function (r) {
      if (btn) btn.disabled = false;
      if (!r.ok) { toast("导出失败（HTTP " + r.status + "）", "err"); return; }
      return r.res.blob().then(function (blob) {
        var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "xiaok-usage-" + S.usageDays + "d.csv";
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1500);
        toast("CSV 已开始下载", "ok");
      });
    });
  }
  function renderUsage() {
    var el = $("#view-usage"); if (!el) return;
    if (!loggedIn()) { el.innerHTML = loginCta("登录后查看用量", "每一次调用的模型、Token、费用、耗时和状态都会记录，可按周期与模型筛选并导出 CSV。"); return; }
    var sm = S.summary || { days: S.usageDays, total_requests: 0, total_tokens: 0, prompt_tokens: 0, completion_tokens: 0, total_cost: 0, avg_latency_ms: 0, success_requests: 0, error_requests: 0, success_rate: 1, active_days: 0, daily: [], by_model: [], by_upstream: [], by_key: [], by_endpoint: [] };
    var days = S.usageDays;
    var metric = S.usageMetric;
    var metricCfg = { cost: { label: "花费（元）", fmt: function (v) { return "¥" + money(v, 4); }, val: function (d) { return Number(d.cost || 0); } }, tokens: { label: "Token", fmt: function (v) { return num(v) + " tokens"; }, val: function (d) { return Number(d.tokens || 0); } }, requests: { label: "请求数", fmt: function (v) { return num(v) + " 次"; }, val: function (d) { return Number(d.requests || 0); } } }[metric] || { label: "花费（元）", fmt: function (v) { return "¥" + money(v, 4); }, val: function (d) { return Number(d.cost || 0); } };
    var chartItems = (sm.daily || []).map(function (d) { return { date: d.date, v: metricCfg.val(d), raw: d }; });
    var chartHtml = barsHtml(chartItems.map(function (x) { return { date: x.date, v: x.v }; }), "v", metricCfg.fmt, metric === "tokens" ? "alt" : "");
    var models = (sm.by_model || []);
    var html = '<div class="row between wrap gap mb"><div><div class="section-kicker">ANALYTICS</div><h2 style="margin:0;font-size:18px">用量分析</h2><p class="small muted" style="margin:2px 0 0">数据来自服务端真实调用日志；所有金额按实际结算记录。</p></div>' +
      '<div class="row gap wrap"><div class="seg" id="usageDays">' + [7, 30, 90].map(function (d) { return '<button class="' + (days === d ? "on" : "") + '" data-days="' + d + '">' + (d === 7 ? "近 7 天" : d === 30 ? "近 30 天" : "近 90 天") + "</button>"; }).join("") + '</div>' +
      '<button class="btn sm ghost" id="usageRefresh" title="刷新">' + ico("refresh") + '</button><button class="btn sm" id="exportCsv">' + ico("download") + "导出 CSV</button></div></div>";
    html += '<div class="grid g4">' +
      statCard("请求总数", num(sm.total_requests), "成功 " + num(sm.success_requests) + " · 失败 " + num(sm.error_requests) + " · 活跃 " + num(sm.active_days) + " 天") +
      statCard("消耗 Token", num(sm.total_tokens), "输入 " + num(sm.prompt_tokens) + " · 输出 " + num(sm.completion_tokens)) +
      statCard("总花费", "¥" + money(sm.total_cost, 4), "按 Token 精确计费", true) +
      statCard("平均延迟", num(sm.avg_latency_ms) + " ms", "成功率 " + (Number(sm.success_rate || 0) * 100).toFixed(1) + "%") +
      "</div>";
    html += '<div class="card mt"><div class="row between wrap gap"><div><b>每日趋势</b><span class="small muted" style="margin-left:8px">' + (sm.peak_day ? "峰值 " + esc(sm.peak_day.date) + " · " + num(sm.peak_day.tokens) + " tokens" : "暂无调用") + '</span></div><div class="seg" id="usageMetric">' + [["cost", "花费"], ["tokens", "Token"], ["requests", "请求"]].map(function (m) { return '<button class="' + (metric === m[0] ? "on" : "") + '" data-metric="' + m[0] + '">' + m[1] + "</button>"; }).join("") + "</div></div>" +
      (chartItems.length ? '<div class="mt">' + chartHtml + '</div><div class="legend"><span><i></i>' + esc(metricCfg.label) + '</span><span class="faint">悬停柱子查看当日数值</span></div>' : emptyHtml("还没有调用记录", "去在线对话发一条消息，或按接入文档调用 API。", "chart")) + "</div>";
    html += '<div class="grid g2 mt">' +
      '<div class="card"><b>按模型统计</b>' + (models.length ? '<div class="tbl-wrap mt" style="border:0"><table class="tbl" style="min-width:420px"><thead><tr><th>模型</th><th>请求</th><th>Token</th><th>花费</th><th>平均延迟</th></tr></thead><tbody>' + models.map(function (m) { return '<tr><td class="mono">' + esc(m.model) + "</td><td>" + num(m.requests) + "</td><td>" + num(m.tokens) + "</td><td>¥" + money(m.cost, 4) + "</td><td>" + (m.avg_latency_ms != null ? num(m.avg_latency_ms) + " ms" : "—") + "</td></tr>"; }).join("") + "</tbody></table></div>" : '<div class="empty mt">暂无模型用量</div>') + "</div>" +
      '<div class="card"><b>按 API Key 统计</b>' + ((sm.by_key || []).length ? '<div class="tbl-wrap mt" style="border:0"><table class="tbl" style="min-width:380px"><thead><tr><th>Key</th><th>请求</th><th>Token</th><th>花费</th></tr></thead><tbody>' + sm.by_key.map(function (k) { return "<tr><td><b>" + esc(k.name) + '</b> <span class="mono faint tiny">' + esc(k.prefix || "") + "</span></td><td>" + num(k.requests) + "</td><td>" + num(k.tokens) + "</td><td>¥" + money(k.cost, 4) + "</td></tr>"; }).join("") + "</tbody></table></div>" : '<div class="empty mt">暂无 Key 用量</div>') + "</div>" +
      '<div class="card"><b>按接口统计</b>' + ((sm.by_endpoint || []).length ? '<div class="tbl-wrap mt" style="border:0"><table class="tbl" style="min-width:320px"><thead><tr><th>接口</th><th>请求</th><th>Token</th><th>花费</th></tr></thead><tbody>' + sm.by_endpoint.map(function (e) { return '<tr><td class="mono">' + esc(e.endpoint) + "</td><td>" + num(e.requests) + "</td><td>" + num(e.tokens) + "</td><td>¥" + money(e.cost, 4) + "</td></tr>"; }).join("") + "</tbody></table></div>" : '<div class="empty mt">暂无接口用量</div>') + "</div>" +
      '<div class="card"><b>按上游线路统计</b>' + ((sm.by_upstream || []).length ? '<div class="tbl-wrap mt" style="border:0"><table class="tbl" style="min-width:320px"><thead><tr><th>线路</th><th>请求</th><th>Token</th><th>花费</th></tr></thead><tbody>' + sm.by_upstream.map(function (u) { return "<tr><td>" + providerDot(u.upstream) + esc(provName(u.upstream)) + "</td><td>" + num(u.requests) + "</td><td>" + num(u.tokens) + "</td><td>¥" + money(u.cost, 4) + "</td></tr>"; }).join("") + "</tbody></table></div>" : '<div class="empty mt">暂无线路用量</div>') + "</div>" +
      "</div>";
    html += '<div class="section-head"><div><div class="section-kicker">CALL LOG</div><h2>调用明细</h2><p>最近 120 条记录' + (S.usageModel ? " · 已筛选模型 " + esc(S.usageModel) : "") + '</p></div><div class="row gap wrap"><select id="usageModel" aria-label="按模型筛选" style="width:auto;min-width:170px;max-width:260px"><option value="">全部模型</option>' + models.map(function (m) { return '<option value="' + esc(m.model) + '"' + (S.usageModel === m.model ? " selected" : "") + ">" + esc(m.model) + "</option>"; }).join("") + '</select><button class="btn sm ghost" id="usageRefresh2">' + ico("refresh") + '刷新</button></div></div>';
    html += '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>时间</th><th>模型</th><th>线路</th><th>接口</th><th>输入</th><th>输出</th><th>耗时</th><th>花费（元）</th><th>状态</th></tr></thead><tbody>' +
      (S.usage.length ? S.usage.map(function (u) {
        var ok = String(u.status || "ok").toLowerCase() === "ok";
        return "<tr><td>" + fmtTime(u.created_at) + '</td><td class="mono">' + esc(u.model) + "</td><td>" + providerDot(u.upstream) + esc(provName(u.upstream || "—")) + '</td><td class="mono tiny">' + esc(u.endpoint || "—") + "</td><td>" + num(u.prompt_tokens) + "</td><td>" + num(u.completion_tokens) + "</td><td>" + num(u.latency_ms || 0) + ' ms</td><td>¥' + money(u.cost, 5) + '</td><td><span class="badge ' + (ok ? "ok" : "err") + '">' + esc(u.status || "ok") + "</span></td></tr>";
      }).join("") : '<tr><td colspan="9" class="center muted" style="padding:24px">暂无调用记录</td></tr>') + "</tbody></table></div>";
    el.innerHTML = html;
    $$("#usageDays [data-days]", el).forEach(function (b) { b.onclick = function () { S.usageDays = Number(b.dataset.days); S._loadedUsageDays = S.usageDays; loadUsage(true); }; });
    $$("#usageMetric [data-metric]", el).forEach(function (b) { b.onclick = function () { S.usageMetric = b.dataset.metric; renderUsage(); }; });
    $("#exportCsv").onclick = exportUsageCsv;
    var rf = function () { loadUsage(true); }; if ($("#usageRefresh")) $("#usageRefresh").onclick = rf; if ($("#usageRefresh2")) $("#usageRefresh2").onclick = rf;
    var um = $("#usageModel"); if (um) um.onchange = function () { S.usageModel = this.value; loadUsage(true); };
  }

  /* ---------- 额度中心 ---------- */
  function doSignin() {
    if (!loggedIn()) { showAuth("login"); return; }
    var btn = $("#signinBtn"); if (btn) btn.disabled = true;
    api("/auth/signin", { body: {} }).then(function (r) {
      if (btn) btn.disabled = false;
      if (r.ok && r.data.success) { toast(r.data.message || "签到成功", "ok"); loadWallet(); loadBalance(); }
      else toast((r.data && r.data.message) || errText(r.data, "签到失败"), "err");
    });
  }
  function walletCalendarHtml(binfo, today) {
    var y = today.getFullYear(), mo = today.getMonth();
    var dates = {};
    (binfo.checkin_dates || []).forEach(function (d) { dates[d] = 1; });
    var firstDow = (new Date(y, mo, 1).getDay() + 6) % 7; // 周一为一周开始
    var dim = new Date(y, mo + 1, 0).getDate();
    var cells = ["一", "二", "三", "四", "五", "六", "日"].map(function (d) { return '<div class="cal-dow">' + d + "</div>"; }).join("");
    for (var b = 0; b < firstDow; b++) cells += '<div class="cal-cell blank"></div>';
    for (var d = 1; d <= dim; d++) {
      var ds = fmtDay(new Date(y, mo, d));
      var cls = "cal-cell" + (dates[ds] ? " on" : "") + (d === today.getDate() ? " today" : "") + (d > today.getDate() ? " future" : "");
      cells += '<div class="' + cls + '" title="' + ds + (dates[ds] ? " · 已签到" : "") + '">' + d + "</div>";
    }
    return '<div class="checkin-cal"><div class="cal-head"><span>' + y + " 年 " + (mo + 1) + ' 月签到日历</span><span>已签 <b style="color:var(--text)">' + (binfo.checkin_month_count || 0) + "</b> 天</span></div><div class=\"cal-grid\">" + cells + "</div></div>";
  }
  function renderWallet() {
    var el = $("#view-wallet"); if (!el) return;
    if (!loggedIn()) { el.innerHTML = loginCta("登录后管理额度", "每日签到领取额度、兑换码充值、邀请好友双方得奖励，每一笔流水都清清楚楚。"); return; }
    var b = S.binfo || {};
    var meta = (S.health && S.health.meta) || {};
    var signed = !!b.signed_in_today;
    var daily = b.daily_checkin_amount != null ? b.daily_checkin_amount : (meta.daily_checkin_amount != null ? meta.daily_checkin_amount : 1);
    var ref = S.referral || {};
    var refCode = ref.code || "";
    var inviteLink = refCode ? (location.origin + location.pathname + "?ref=" + encodeURIComponent(refCode)) : "";
    var today = new Date();
    var html = '<div class="wallet-grid">';
    html += '<div class="wallet-card"><div class="row between wrap"><span class="small muted">当前账户余额</span><span class="badge teal">实时结算</span></div><div class="wallet-balance"><small>¥</small>' + money(S.balance) + '</div><p class="small muted" style="margin:2px 0 12px">输入 ¥' + money(b.price_in != null ? b.price_in : meta.price_in, 3) + " / 输出 ¥" + money(b.price_out != null ? b.price_out : meta.price_out, 3) + " 每千 Token；余额不足时请求会被拒绝，不会欠费。</p>" +
      '<div class="row gap wrap"><button class="btn primary" id="signinBtn"' + (signed ? " disabled" : "") + ">" + ico("gift") + (signed ? "今日已签到" : "每日签到 +¥" + money(daily)) + '</button><button class="btn ghost" data-go="usage">' + ico("chart") + '查看用量</button><button class="btn ghost" data-go="chat">' + ico("chat") + "去对话</button></div>" +
      '<div class="streak-row"><span class="streak-chip">' + ico("zap") + '连续签到 <b>' + (b.checkin_streak || 0) + '</b> 天</span><span class="streak-chip">' + ico("receipt") + '本月已签 <b>' + (b.checkin_month_count || 0) + '</b> 天</span><span class="streak-chip">' + ico("users") + '邀请奖励 <b>¥' + money(b.invite_bonus != null ? b.invite_bonus : meta.invite_bonus) + "</b></span></div>" +
      walletCalendarHtml(b, today) + "</div>";
    html += '<div style="display:grid;gap:14px">' +
      '<div class="wallet-card"><div class="row between"><b>' + ico("ticket") + ' 兑换码充值</b><span class="badge">即时到账</span></div><p class="small muted" style="margin:5px 0 10px">输入管理员发放的兑换码，额度立即计入余额；同一个兑换码可使用次数由管理员设置。</p><div class="redeem-row"><input class="input mono" id="redeemCode" placeholder="例如 XK-AB12CD34" autocomplete="off"><button class="btn primary" id="redeemBtn">兑换</button></div><p class="form-msg" id="redeemMsg"></p></div>' +
      '<div class="wallet-card"><div class="row between"><b>' + ico("users") + ' 邀请好友</b><span class="badge teal">双方各得 ¥' + money(ref.bonus_each != null ? ref.bonus_each : (meta.invite_bonus || 0)) + '</span></div><p class="small muted" style="margin:5px 0 0">把邀请码或链接发给朋友，对方注册时填写即可；奖励自动入账，无上限。</p>' +
      '<div class="ref-code"><code id="refCode">' + esc(refCode || "加载中…") + '</code><button class="btn sm" id="copyRefCode"' + (refCode ? "" : " disabled") + ">" + ico("copy") + '复制邀请码</button></div>' +
      '<div class="row gap wrap"><button class="btn sm ghost" id="copyRefLink"' + (refCode ? "" : " disabled") + ">" + ico("link") + '复制邀请链接</button><span class="small muted" style="margin-left:auto">已邀请 <b>' + (ref.invited_count || 0) + '</b> 人 · 累计奖励 <b>¥' + money(ref.total_bonus || 0, 3) + "</b></span></div>" +
      ((ref.recent || []).length ? '<div class="mt" style="border-top:1px dashed var(--line);padding-top:8px">' + ref.recent.map(function (x) { return '<div class="row between small" style="padding:3px 0"><span>' + esc(x.username || "用户") + '</span><span class="muted">' + fmtTime(x.created_at) + ' · +¥' + money(x.bonus, 2) + "</span></div>"; }).join("") + "</div>" : '<p class="tiny faint" style="margin:9px 0 0">还没有邀请记录，复制链接分享给朋友吧。</p>') +
      "</div></div>";
    var filtered = S.tx.filter(function (t) { return S.txFilter === "all" ? true : S.txFilter === "in" ? Number(t.amount) >= 0 : Number(t.amount) < 0; });
    html += '<div class="section-head"><div><div class="section-kicker">LEDGER</div><h2>额度流水</h2><p>签到、兑换、邀请奖励、调用扣费与管理员调账记录</p></div><div class="tx-filter seg" id="txFilter">' + [["all", "全部"], ["in", "入账"], ["out", "支出"]].map(function (x) { return '<button class="' + (S.txFilter === x[0] ? "on" : "") + '" data-txf="' + x[0] + '">' + x[1] + "</button>"; }).join("") + "</div></div>";
    html += '<div class="card">' + (filtered.length ? filtered.map(function (t) {
      var plus = Number(t.amount) >= 0;
      return '<div class="tx-item"><div class="ti-l"><span class="tx-ic ' + (plus ? "plus" : "minus") + '">' + ico(TX_ICON[t.kind] || "receipt") + '</span><div><b>' + esc(TX_LABEL[t.kind] || t.kind || "额度变动") + '</b><div class="small muted">' + fmtFull(t.created_at) + (t.note ? " · " + esc(t.note) : "") + '</div></div></div><div style="text-align:right;flex:none"><div class="tx-amt ' + (plus ? "plus" : "minus") + '">' + (plus ? "+" : "") + money(t.amount, 4) + ' 元</div><div class="small muted">余额 ¥' + money(t.balance_after, 4) + "</div></div></div>";
    }).join("") : emptyHtml("暂无流水", S.txFilter === "all" ? "签到、兑换或调用一次后，这里会出现记录。" : "切换筛选条件看看", "receipt")) + "</div>";
    el.innerHTML = html;
    $("#signinBtn").onclick = doSignin;
    $("#redeemBtn").onclick = function () {
      var code = $("#redeemCode").value.trim(); var m = $("#redeemMsg");
      if (!code) { m.textContent = "请输入兑换码"; m.className = "form-msg err"; return; }
      var btn = $("#redeemBtn"); btn.disabled = true;
      api("/auth/redeem", { body: { code: code } }).then(function (r) {
        btn.disabled = false;
        if (r.ok) { m.textContent = r.data.message || "兑换成功"; m.className = "form-msg ok"; $("#redeemCode").value = ""; toast("兑换成功", "ok"); loadWallet(); }
        else { m.textContent = errText(r.data, "兑换失败"); m.className = "form-msg err"; }
      });
    };
    var cc = $("#copyRefCode"); if (cc && refCode) cc.onclick = function () { copy(refCode, "邀请码已复制"); };
    var cl = $("#copyRefLink"); if (cl && refCode) cl.onclick = function () { copy(inviteLink, "邀请链接已复制"); };
    $$("#txFilter [data-txf]", el).forEach(function (b2) { b2.onclick = function () { S.txFilter = b2.dataset.txf; renderWallet(); }; });
  }

  /* ---------- 接入文档 ---------- */
  function docKey() {
    if (S.recentKey) return S.recentKey;
    if (S.token && S.token.indexOf("sk_proxy_") === 0) return S.token;
    return "sk_proxy_你的Key";
  }
  function buildDocSamples(url, key) {
    return {
      curl: [
        "curl " + url + "/v1/chat/completions \\",
        '  -H "Content-Type: application/json" \\',
        '  -H "Authorization: Bearer ' + key + '" \\',
        "  -d '{",
        '    "model": "xkb-gpt-5",',
        '    "messages": [{"role": "user", "content": "你好，介绍一下自己"}],',
        '    "stream": false',
        "  }'"
      ].join("\n"),
      python: [
        "from openai import OpenAI",
        "",
        "client = OpenAI(",
        '    base_url="' + url + '/v1",',
        '    api_key="' + key + '",',
        ")",
        "",
        "resp = client.chat.completions.create(",
        '    model="xkb-gpt-5",',
        '    messages=[{"role": "user", "content": "你好"}],',
        ")",
        "print(resp.choices[0].message.content)"
      ].join("\n"),
      js: [
        'import OpenAI from "openai";',
        "",
        "const client = new OpenAI({",
        '  baseURL: "' + url + '/v1",',
        '  apiKey: "' + key + '",',
        "});",
        "",
        "const resp = await client.chat.completions.create({",
        '  model: "xkb-gpt-5",',
        '  messages: [{ role: "user", content: "你好" }],',
        "});",
        "console.log(resp.choices[0].message.content);"
      ].join("\n"),
      anthropic: [
        'export ANTHROPIC_BASE_URL="' + url + '"',
        'export ANTHROPIC_AUTH_TOKEN="' + key + '"',
        'export ANTHROPIC_MODEL="xkb-gpt-5"',
        "# 然后直接运行 claude；服务同时提供 /v1/messages 与 /v1/messages/count_tokens"
      ].join("\n"),
      sdk: [
        "import anthropic",
        "",
        "client = anthropic.Anthropic(",
        '    base_url="' + url + '",',
        '    api_key="' + key + '",',
        ")",
        "",
        "msg = client.messages.create(",
        '    model="xkb-gpt-5",',
        "    max_tokens=512,",
        '    messages=[{"role": "user", "content": "你好"}],',
        ")",
        "print(msg.content[0].text)"
      ].join("\n"),
      stream: [
        "curl -N " + url + "/v1/chat/completions \\",
        '  -H "Content-Type: application/json" \\',
        '  -H "Authorization: Bearer ' + key + '" \\',
        '  -d \'{"model":"xkb-gpt-5","stream":true,"messages":[{"role":"user","content":"写一首关于冬天的短诗"}]}\''
      ].join("\n")
    };
  }
  function presetDefs() {
    return [
      { id: "cherry", name: "Cherry Studio", sub: "OpenAI 兼容", body: function (u, k) {
        return '<ol><li>打开「设置 → 模型服务」，点击添加，提供商类型选择 <b>OpenAI</b>。</li><li>API 地址填 <span class="mono">' + esc(u) + '/v1</span>，API 密钥填你的 <span class="mono">sk_proxy_…</span>。</li><li>点击「管理」添加模型，模型 ID 从「模型广场」复制，例如 <span class="mono">xkb-gpt-5</span>。</li><li>回到对话页顶部选择刚添加的模型即可开始聊天。</li></ol>';
      } },
      { id: "chatbox", name: "Chatbox", sub: "OpenAI API 兼容", body: function (u) {
        return '<ol><li>设置 → 模型提供方 → 选择 <b>OpenAI API 兼容</b>。</li><li>API 域名填 <span class="mono">' + esc(u) + '/v1</span>（注意带 /v1）。</li><li>API Key 填 <span class="mono">sk_proxy_…</span>，模型选择「自定义模型」并填入模型 ID。</li><li>保存后返回聊天界面，发送消息测试连通性。</li></ol>';
      } },
      { id: "cursor", name: "Cursor", sub: "Override Base URL", body: function (u) {
        return '<ol><li>打开 Cursor 设置 → <b>Models</b> → 添加模型（或打开 OpenAI API Key 设置）。</li><li>关闭默认模型列表校验，添加自定义模型 ID（如 <span class="mono">xkb-gpt-5</span>）。</li><li>填入 API Key 后，在 <b>Override OpenAI Base URL</b> 中填 <span class="mono">' + esc(u) + '/v1</span>。</li><li>点击 Verify，通过后在 Chat / Composer 中选择该模型。</li></ol>';
      } },
      { id: "claude", name: "Claude Code", sub: "Anthropic 环境变量", body: function (u) {
        return '<p>在终端中设置环境变量后直接运行 <span class="mono">claude</span>：</p><pre class="code-block" style="min-height:0;margin:8px 0">export ANTHROPIC_BASE_URL="' + esc(u) + '"\nexport ANTHROPIC_AUTH_TOKEN="' + esc(docKey()) + '"\nexport ANTHROPIC_MODEL="xkb-gpt-5"</pre><p class="small muted">Windows PowerShell 用 <span class="mono">$env:ANTHROPIC_BASE_URL="..."</span> 的写法；本服务实现了 /v1/messages 与 /v1/messages/count_tokens。</p>';
      } },
      { id: "cline", name: "Cline / Roo Code", sub: "VS Code 插件", body: function (u) {
        return '<ol><li>在 VS Code 中打开 Cline（或 Roo Code）设置。</li><li>API Provider 选择 <b>OpenAI Compatible</b>。</li><li>Base URL 填 <span class="mono">' + esc(u) + '/v1</span>，API Key 填 <span class="mono">sk_proxy_…</span>。</li><li>Model ID 填 <span class="mono">xkb-gpt-5</span>（或模型广场里任意 ID），保存后即可读写代码。</li></ol>';
      } },
      { id: "dify", name: "Dify", sub: "OpenAI-API-compatible", body: function (u) {
        return '<ol><li>设置 → 模型供应商 → 添加 <b>OpenAI-API-compatible</b>。</li><li>API endpoint 填 <span class="mono">' + esc(u) + '/v1</span>，API Key 填 <span class="mono">sk_proxy_…</span>。</li><li>模型类型选择 LLM，模型名称填模型 ID（如 <span class="mono">xkb-gpt-5</span>）。</li><li>保存后在「工作室」创建应用即可选用该模型。</li></ol>';
      } },
      { id: "lobe", name: "LobeChat", sub: "OpenAI 兼容", body: function (u) {
        return '<ol><li>设置 → 语言模型 → 找到 <b>OpenAI</b>。</li><li>API 地址填 <span class="mono">' + esc(u) + '/v1</span>，API Key 填 <span class="mono">sk_proxy_…</span>。</li><li>在模型列表中开启「自定义模型」并输入模型 ID。</li><li>返回会话页选择模型后开始聊天。</li></ol>';
      } },
      { id: "nextchat", name: "NextChat", sub: "自定义接口", body: function (u) {
        return '<ol><li>设置 → 自定义接口。</li><li>接口地址填 <span class="mono">' + esc(u) + '/v1</span>，API Key 填 <span class="mono">sk_proxy_…</span>。</li><li>模型填 <span class="mono">xkb-gpt-5</span>，保存后回到对话即可使用。</li></ol>';
      } },
      { id: "openwebui", name: "Open WebUI", sub: "OpenAI 连接", body: function (u) {
        return '<ol><li>管理员面板 → 设置 → 连接 → OpenAI API。</li><li>API Base URL 填 <span class="mono">' + esc(u) + '/v1</span>，API Key 填 <span class="mono">sk_proxy_…</span>。</li><li>保存后点「刷新」拉取模型列表，或手动添加模型 ID。</li><li>在聊天界面左上角选择模型开始对话。</li></ol>';
      } },
      { id: "immersive", name: "沉浸式翻译", sub: "自定义 AI 服务", body: function (u) {
        return '<ol><li>设置 → 翻译服务 → 添加「自定义 AI 服务」。</li><li>API 地址填 <span class="mono">' + esc(u) + '/v1/chat/completions</span>，API Key 填 <span class="mono">sk_proxy_…</span>。</li><li>模型填 <span class="mono">xkb-gpt-5</span>，保存并设为默认翻译服务。</li></ol>';
      } },
      { id: "continue", name: "VS Code Continue", sub: "config.json", body: function (u, k) {
        return '<p>在 <span class="mono">config.json</span> 的 models 数组中添加：</p><pre class="code-block" style="min-height:0;margin:8px 0">{\n  "title": "XiaoK Relay",\n  "provider": "openai",\n  "model": "xkb-gpt-5",\n  "apiBase": "' + esc(u) + '/v1",\n  "apiKey": "' + esc(k) + '"\n}</pre><p class="small muted">保存后重载 VS Code，在 Continue 面板选择该配置。</p>';
      } },
      { id: "sdk", name: "OpenAI / Anthropic SDK", sub: "代码直接接入", body: function (u, k) {
        return '<p><b>OpenAI SDK</b>：<span class="mono">base_url="' + esc(u) + '/v1"</span>，<span class="mono">api_key="' + esc(k) + '"</span>。</p><p><b>Anthropic SDK</b>：<span class="mono">base_url="' + esc(u) + '"</span>，<span class="mono">api_key="' + esc(k) + '"</span>，SDK 会自动请求 <span class="mono">/v1/messages</span>。</p><p class="small muted">两个 SDK 都支持流式输出；完整示例见左侧代码标签页。</p>';
      } }
    ];
  }
  function showPreset(id, url, key) {
    var def = presetDefs().filter(function (p) { return p.id === id; })[0]; if (!def) return;
    $("#dialogCard").innerHTML = '<button class="icon-btn modal-x" data-close="dialogModal" aria-label="关闭">✕</button><div class="section-kicker">PRESET</div><h2 style="margin:0 0 10px;font-size:18px">' + esc(def.name) + '</h2><div class="muted" style="line-height:1.85;font-size:13px">' + def.body(url, key) + '</div><div class="row gap wrap mt"><button class="btn primary" id="presetCopyBase">' + ico("copy") + '复制 Base URL</button><button class="btn" id="presetCopyKey">' + ico("copy") + '复制 API Key</button></div>';
    openModal("dialogModal");
    $("#presetCopyBase").onclick = function () { copy(def.id === "claude" ? url : url + "/v1", "地址已复制"); };
    $("#presetCopyKey").onclick = function () {
      if (docKey().indexOf("sk_proxy_") !== 0) { toast("请先登录并创建 API Key，再复制真实 Key", "err"); return; }
      copy(docKey(), "API Key 已复制");
    };
  }
  function renderDocs() {
    var el = $("#view-docs"); if (!el) return;
    var base = CFG.BASE || location.origin; var url = base + CFG.PREFIX;
    var key = docKey();
    var samples = buildDocSamples(url, key);
    var docsTabs = [["curl", "cURL"], ["python", "Python"], ["js", "Node.js"], ["anthropic", "Claude Code"], ["sdk", "Anthropic SDK"], ["stream", "流式 SSE"]];
    var presets = presetDefs();
    var endpoints = [
      ["POST", "/v1/chat/completions", "OpenAI 对话补全，支持 stream 流式与 reasoning_effort"],
      ["POST", "/v1/messages", "Anthropic Messages 兼容，可接入 Claude Code"],
      ["POST", "/v1/messages/count_tokens", "Anthropic Token 估算"],
      ["GET", "/v1/models", "当前可用模型列表（OpenAI 格式）"],
      ["GET", "/v1/catalog", "模型广场目录，含标签、线路与价格"],
      ["GET", "/v1/aliases/health", "品牌别名健康状态"],
      ["GET", "/health", "服务状态、站点设置与上游概览（公开）"],
      ["POST", "/auth/register", "注册账号（可带 ref 邀请码）"],
      ["POST", "/auth/login", "登录，签发会话令牌 access_token"],
      ["GET", "/auth/keys", "当前账号的 API Key 列表（不含明文）"],
      ["POST", "/auth/keys/{id}/rotate", "轮换 Key 明文，旧 Key 立即失效"],
      ["GET", "/auth/usage/summary", "用量汇总：按日 / 模型 / Key / 接口 / 线路"],
      ["GET", "/auth/usage/export", "导出用量明细 CSV（带 BOM）"],
      ["GET", "/auth/referral", "邀请码、邀请人数与奖励记录"]
    ];
    var html = '<div class="card mb"><div class="row between wrap gap"><div style="min-width:0"><div class="section-kicker">BASE URL</div><b>API 接入地址</b><div class="key-prefix mt" style="display:inline-block">' + esc(url + "/v1") + '</div></div><div class="row gap wrap"><button class="btn sm" id="docCopyBase">' + ico("copy") + '复制地址</button>' + (loggedIn() ? '<button class="btn sm ghost" data-go="keys">管理我的 Key</button>' : '<button class="btn sm primary" data-auth="login">登录后创建 Key</button>') + '</div></div>' +
      '<p class="small muted" style="margin:10px 0 0;line-height:1.8">认证请求头：<span class="mono">Authorization: Bearer sk_proxy_…</span> 或 <span class="mono">X-API-Key: sk_proxy_…</span>。模型列表：<span class="mono">GET ' + esc(url) + '/v1/models</span>。所有接口都带 <span class="mono">' + esc(CFG.PREFIX) + "</span> 前缀（Nginx 反代时会去掉前缀转发到后端）。</p></div>";
    html += '<div class="doc-grid"><div class="card"><div class="tabs" id="docTabs">' + docsTabs.map(function (t) { return '<button class="' + (S.docTab === t[0] ? "on" : "") + '" data-code="' + t[0] + '">' + t[1] + "</button>"; }).join("") + '</div><pre class="code-block" id="docCode">' + esc(samples[S.docTab] || samples.curl) + '<button class="cp" id="docCopyCode">复制</button></pre><p class="small muted" style="margin:9px 0 0">在线对话使用会话令牌鉴权；外部客户端请使用 API Key。模型 ID 可以换成「模型广场」里的任意 ID。</p></div>' +
      '<div class="card"><div class="row between"><div><b>常用客户端预设</b><p class="small muted" style="margin:3px 0 10px">点击查看逐步配置说明，并可一键复制字段</p></div></div><div class="preset-grid">' + presets.map(function (p) { return '<button class="preset-btn" data-preset="' + p.id + '">' + esc(p.name) + "<small>" + esc(p.sub) + "</small></button>"; }).join("") + "</div></div></div>";
    html += '<div class="grid g2 mt"><div class="card"><b>接口一览</b><div style="margin-top:8px">' + endpoints.map(function (r) { return '<div class="endpoint"><span class="method ' + (r[0] === "POST" ? "post" : r[0] === "PATCH" ? "patch" : "") + '">' + r[0] + '</span><span class="mono">' + esc(CFG.PREFIX + r[1]) + '</span><span class="muted">' + r[2] + "</span></div>"; }).join("") + '</div></div>' +
      '<div><div class="card mb"><b>响应头与错误码</b><p class="small muted" style="line-height:1.85;margin:8px 0 0">成功调用会返回 <span class="mono">X-Request-Id</span>（排查用）、<span class="mono">X-Upstream</span>（实际线路）、<span class="mono">X-Cost</span>（本次费用）、<span class="mono">X-Balance-Remaining</span>（剩余余额）；Anthropic 接口同样返回这些头。</p><div class="mt small" style="display:grid;gap:5px"><div><b>401</b> · API Key / 会话令牌无效或已过期</div><div><b>402</b> · 余额不足，或当前 Key 的额度已用尽</div><div><b>403</b> · 账号停用、该 Key 不允许此模型，或未启用任何 Key</div><div><b>429</b> · 每分钟请求过多 / 并发达到上限</div><div><b>502</b> · 上游不可用（服务已自动尝试其他线路）</div></div></div>' +
      '<div class="card"><b>计费与隐私</b><p class="small muted" style="margin:8px 0 0;line-height:1.85">输入 ¥' + money(S.health && S.health.meta ? S.health.meta.price_in : 0.002, 3) + " / 千 Token，输出 ¥" + money(S.health && S.health.meta ? S.health.meta.price_out : 0.008, 3) + " / 千 Token，单次最低 ¥" + money(S.health && S.health.meta ? S.health.meta.min_charge : 0.001, 3) + "。流式请求在生成结束后结算；上游未返回 usage 时按内容长度估算。在线对话记录只保存在你的浏览器，服务端只记录用量账本，不保存对话正文。</p></div></div></div>";
    el.innerHTML = html;
    function setCode(k) {
      S.docTab = k;
      var codeEl = $("#docCode"); if (codeEl) codeEl.innerHTML = esc(samples[k] || samples.curl) + '<button class="cp" id="docCopyCode">复制</button>';
      var cp = $("#docCopyCode"); if (cp) cp.onclick = function () { copy(samples[S.docTab] || samples.curl, "示例已复制"); };
      $$("#docTabs button", el).forEach(function (b) { b.classList.toggle("on", b.dataset.code === S.docTab); });
    }
    $$("#docTabs button", el).forEach(function (b) { b.onclick = function () { setCode(b.dataset.code); }; });
    setCode(S.docTab);
    $("#docCopyBase").onclick = function () { copy(url + "/v1", "Base URL 已复制"); };
    $$(".preset-btn", el).forEach(function (b) { b.onclick = function () { showPreset(b.dataset.preset, url, key); }; });
  }

  /* ---------- 服务状态 ---------- */
  function probeGridHtml() {
    if (!S.probe || !S.probe.length) return '<div class="empty">暂无探测结果，点击「重新探测」获取实时状态</div>';
    return S.probe.map(function (u) {
      var configured = u.configured === true || u.has_key === true || u.model_count > 0;
      var st = !configured ? '<span class="badge">未配置</span>' : u.reachable === true ? '<span class="badge ok">可达</span>' : u.reachable === false ? '<span class="badge err">不可达</span>' : '<span class="badge warn">未探测</span>';
      return '<div class="up-card"><div class="uc-head"><h4>' + providerDot(u.name) + esc(provName(u.name)) + "</h4>" + st + '</div><p class="small muted">' + (u.model_count || 0) + " 个模型" + (u.latency_ms != null ? " · 延迟 " + u.latency_ms + " ms" : "") + '</p><p class="small faint mono" style="word-break:break-all">' + esc(u.base_url || "") + "</p>" + (u.last_error ? '<p class="small" style="color:var(--err)">' + esc(probeErr(u.last_error)) + "</p>" : "") + "</div>";
    }).join("");
  }
  function runProbe() {
    if (S.probeLoading) return;
    S.probeLoading = true;
    var g = $("#upGrid"); if (g) g.innerHTML = '<div class="empty"><span class="spinner"></span> 正在探测各上游…</div>';
    api("/upstreams").then(function (r) {
      S.probeLoading = false;
      if (r.ok && Array.isArray(r.data)) { S.probe = r.data; S.probeAt = Date.now(); }
      var grid = $("#upGrid"); if (grid) grid.innerHTML = probeGridHtml();
      var at = $("#probeAt"); if (at && S.probeAt) at.textContent = "最近探测：" + new Date(S.probeAt).toLocaleTimeString("zh-CN");
    });
  }
  function probeErr(err) {
    var s = String(err || "").trim(); if (!s) return "";
    if (/all connection attempts failed|connection refused|connecterror|failed to connect|nodename nor servname|name or service not known/i.test(s)) return "无法连接上游（请检查网络或接口地址）";
    if (/timed? ?out|timeout/i.test(s)) return "连接超时（请稍后重试）";
    var m = s.match(/HTTP\s*(\d{3})/i);
    if (m) {
      var c = m[1];
      if (c === "401") return "上游鉴权失败（HTTP 401，请检查 API Key）";
      if (c === "403") return "上游拒绝访问（HTTP 403）";
      if (c === "404") return "上游接口地址不存在（HTTP 404）";
      if (c === "429") return "上游限流（HTTP 429）";
      if (Number(c) >= 500) return "上游服务异常（HTTP " + c + "）";
      return "上游返回错误（HTTP " + c + "）";
    }
    return s;
  }
  function tryAdminUnlock(key, msgEl) {
    if (!key) { if (msgEl) { msgEl.textContent = "请输入管理员密钥"; msgEl.className = "form-msg err"; } return; }
    var old = S.adminKey; S.adminKey = key;
    adminApi("/stats").then(function (r) {
      if (r.ok) { store.setRaw("xkb_admin_key", key); S.adminTab = "stats"; toast("已进入管理后台", "ok"); showView("admin"); }
      else { S.adminKey = old; if (msgEl) { msgEl.textContent = errText(r.data, "管理员密钥无效"); msgEl.className = "form-msg err"; } }
    });
  }
  function renderStatus() {
    var el = $("#view-status"); if (!el) return;
    var h = S.health || {}; var ups = h.upstreams || [];
    var html = '<div class="grid g4 mb">' + statCard("服务状态", h.ok ? "在线" : "检测中", "API 版本 v" + esc(h.version || "2.0.0")) + statCard("已配置上游", String(ups.filter(function (u) { return u.enabled && (u.has_key || u.configured); }).length), "共 " + ups.length + " 条线路") + statCard("模型总数", String(S.catalog.length), "含品牌别名与原始模型") + statCard("计费模式", "按 Token", "输入 / 输出分别计价", true) + "</div>";
    html += '<div class="card mb"><div class="row between wrap gap"><div><b>上游线路探测</b><p class="small muted" style="margin:2px 0 0">实时请求各上游 <span class="mono">/models</span>，显示延迟与可达性</p></div><div class="row gap wrap"><span class="small faint" id="probeAt">' + (S.probeAt ? "最近探测：" + new Date(S.probeAt).toLocaleTimeString("zh-CN") : "") + '</span><button class="btn sm primary" id="probeBtn">' + ico("refresh") + '重新探测</button></div></div><div class="status-grid mt" id="upGrid">' + probeGridHtml() + "</div></div>";
    html += '<div class="card"><b>管理员入口</b><p class="small muted" style="margin:4px 0 8px">管理后台使用独立的 <span class="mono">X-Admin-Key</span>（对应服务端 <span class="mono">ADMIN_KEY</span>），与普通账号无关。</p>' +
      (S.adminKey ? '<div class="row between wrap gap"><span class="small" style="color:var(--ok)">已保存管理员密钥，可直接进入。</span><button class="btn primary" id="adminGo">进入管理后台 ' + ico("arrow") + "</button></div>" : '<div class="redeem-row" style="max-width:480px"><input class="input" id="adminKeyInput" type="password" placeholder="输入管理员密钥" autocomplete="off"><button class="btn" id="adminUnlockBtn">进入管理后台</button></div><p class="form-msg" id="adminUnlockMsg"></p>') + "</div>";
    el.innerHTML = html;
    $("#probeBtn").onclick = runProbe;
    if ($("#adminGo")) $("#adminGo").onclick = function () { showView("admin"); };
    if ($("#adminUnlockBtn")) $("#adminUnlockBtn").onclick = function () { tryAdminUnlock($("#adminKeyInput").value.trim(), $("#adminUnlockMsg")); };
    if ($("#adminKeyInput")) $("#adminKeyInput").onkeydown = function (e) { if (e.key === "Enter") tryAdminUnlock(this.value.trim(), $("#adminUnlockMsg")); };
    if (!S.probe && !S.probeLoading) runProbe();
  }

  /* ---------- 管理后台 ---------- */
  function renderAdmin() {
    var el = $("#view-admin"); if (!el) return;
    if (!S.adminKey) {
      el.innerHTML = '<div class="card center" style="padding:48px 20px"><div class="ec-logo" style="width:44px;height:44px;border-radius:12px;background:var(--logo-tile);color:var(--logo-fg);display:grid;place-items:center;margin:0 auto 12px;font-weight:800;font-family:var(--font-display);font-size:19px">K</div><h2 style="margin:0 0 6px;font-family:var(--font-display)">管理员验证</h2><p class="muted small">请输入服务端配置的 ADMIN_KEY 后继续</p><div class="redeem-row" style="max-width:420px;margin:16px auto 0"><input class="input" id="adminKeyInput2" type="password" placeholder="X-Admin-Key" autocomplete="off"><button class="btn primary" id="adminUnlock2">进入</button></div><p class="form-msg err" id="adminMsg"></p></div>';
      $("#adminUnlock2").onclick = function () { tryAdminUnlock($("#adminKeyInput2").value.trim(), $("#adminMsg")); };
      $("#adminKeyInput2").onkeydown = function (e) { if (e.key === "Enter") tryAdminUnlock(this.value.trim(), $("#adminMsg")); };
      return;
    }
    var tabs = [["stats", "数据概览"], ["users", "用户管理"], ["codes", "兑换码"], ["settings", "系统设置"], ["usage", "调用日志"]];
    el.innerHTML = '<div class="row between wrap gap mb"><div class="admin-tabs" style="margin:0">' + tabs.map(function (t) { return '<button data-atab="' + t[0] + '" class="' + (S.adminTab === t[0] ? "on" : "") + '">' + t[1] + "</button>"; }).join("") + '</div><button class="btn sm ghost" id="adminExit">' + ico("logout") + '退出后台</button></div><div id="adminBody"><div class="empty"><span class="spinner"></span> 加载中…</div></div>';
    $$("[data-atab]", el).forEach(function (b) { b.onclick = function () { S.adminTab = b.dataset.atab; if (b.dataset.atab !== "codes") S.adminBatchCodes = []; renderAdmin(); }; });
    $("#adminExit").onclick = function () { S.adminKey = ""; store.setRaw("xkb_admin_key", ""); S.adminTab = "stats"; toast("已退出管理后台"); renderAdmin(); };
    var body = $("#adminBody");
    if (S.adminTab === "stats") loadAdminStats(body);
    else if (S.adminTab === "users") loadAdminUsers(body, S.adminQ);
    else if (S.adminTab === "codes") loadAdminCodes(body);
    else if (S.adminTab === "settings") loadAdminSettings(body);
    else if (S.adminTab === "usage") loadAdminUsage(body);
  }
  function loadAdminStats(body) {
    adminApi("/stats").then(function (r) {
      if (!r.ok) { body.innerHTML = emptyHtml("加载失败", esc(errText(r.data)), "info"); return; }
      var d = r.data; var daily = d.daily || [];
      body.innerHTML = '<div class="grid g4">' +
        statCard("注册用户", num(d.users), "近 7 日新增 " + num(d.new_users_7d || 0)) +
        statCard("启用 Key", num(d.active_keys), "当前可调用") +
        statCard("今日调用", num(d.today.calls), "花费 ¥" + money(d.today.cost, 4) + " · " + num(d.today.tokens || 0) + " tokens", true) +
        statCard("今日签到", num(d.today.signins), "每日签到人数") +
        statCard("累计调用", num(d.totals ? d.totals.calls : 0), "全部历史记录") +
        statCard("累计花费", "¥" + money(d.totals ? d.totals.cost : 0, 4), "已结算金额") +
        statCard("累计 Token", num(d.totals ? d.totals.tokens : 0), "输入 + 输出") +
        statCard("每日签到额度", "¥" + money((S.health && S.health.meta && S.health.meta.daily_checkin_amount) || 0), "可在系统设置调整") + "</div>" +
        '<div class="grid g2 mt"><div class="card"><b>近 14 天调用次数</b>' + barsHtml(daily, "calls", function (v) { return num(v) + " 次"; }) + '<div class="legend"><span><i></i>调用次数</span></div></div><div class="card"><b>近 14 天花费</b>' + barsHtml(daily, "cost", function (v) { return "¥" + money(v, 4); }, "alt") + '<div class="legend"><span><i class="teal"></i>花费（元）</span></div></div></div>' +
        '<div class="card mt"><b>今日热门模型</b>' + (d.top_models_today && d.top_models_today.length ? '<div class="tbl-wrap mt" style="border:0"><table class="tbl" style="min-width:320px"><thead><tr><th>模型</th><th>调用次数</th></tr></thead><tbody>' + d.top_models_today.map(function (m) { return '<tr><td class="mono">' + esc(m.alias) + "</td><td>" + num(m.calls) + "</td></tr>"; }).join("") + "</tbody></table></div>" : '<div class="empty mt">今天还没有调用</div>') + "</div>";
    });
  }
  function adminUsersTableHtml(items) {
    if (!items || !items.length) return emptyHtml("没有匹配的用户", "换个关键词搜索试试", "users");
    return '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>ID</th><th>用户名 / 邮箱</th><th>余额</th><th>状态</th><th>注册时间</th><th>操作</th></tr></thead><tbody>' + items.map(function (u) {
      return '<tr><td>#' + u.id + "</td><td><b>" + esc(u.username) + '</b><div class="tiny muted">' + esc(u.email || "—") + '</div></td><td>¥' + money(u.balance, 4) + '</td><td><span class="badge ' + (u.is_active ? "ok" : "err") + '">' + (u.is_active ? "正常" : "停用") + "</span></td><td>" + fmtTime(u.created_at) + '</td><td><div class="row gap"><button class="btn xs" data-ub="' + u.id + '" data-uname="' + esc(u.username) + '">调账</button><button class="btn xs ' + (u.is_active ? "danger" : "") + '" data-us="' + u.id + '" data-on="' + (u.is_active ? "1" : "0") + '">' + (u.is_active ? "停用" : "启用") + "</button></div></td></tr>";
    }).join("") + "</tbody></table></div>";
  }
  function loadAdminUsers(body, q) {
    adminApi("/users?limit=100" + (q ? "&q=" + encodeURIComponent(q) : "")).then(function (r) {
      if (!r.ok) { body.innerHTML = emptyHtml("加载失败", esc(errText(r.data)), "info"); return; }
      var data = r.data; var items = Array.isArray(data) ? data : (data.items || []);
      S.adminUsers = items;
      body.innerHTML = '<div class="toolbar"><div class="search">' + ico("search") + '<input class="input" id="auQ" placeholder="搜索用户名或邮箱…" value="' + esc(q || "") + '"></div><button class="btn sm" id="auSearch">搜索</button><span class="badge" style="margin-left:auto">共 ' + (data.total != null ? data.total : items.length) + " 人</span></div>" + adminUsersTableHtml(items);
      function doSearch() { S.adminQ = $("#auQ").value.trim(); loadAdminUsers(body, S.adminQ); }
      $("#auSearch").onclick = doSearch;
      $("#auQ").onkeydown = function (e) { if (e.key === "Enter") doSearch(); };
      $$("[data-us]", body).forEach(function (b) {
        b.onclick = function () {
          var uidv = b.dataset.us, active = b.dataset.on === "1";
          confirmDialog(active ? "停用这个用户？" : "重新启用这个用户？", active ? "停用后该用户的 API Key 与会话令牌将无法继续调用，余额保留。" : "启用后用户可以继续登录与调用。", active ? "停用" : "启用", function () {
            return adminApi("/users/" + uidv + "/status", { body: { is_active: !active } }).then(function (x) {
              if (x.ok) { toast(active ? "已停用" : "已启用", "ok"); loadAdminUsers(body, S.adminQ); } else toast(errText(x.data), "err");
            });
          }, active);
        };
      });
      $$("[data-ub]", body).forEach(function (b) {
        b.onclick = function () {
          var uidv = b.dataset.ub, uname = b.dataset.uname || ("#" + uidv);
          $("#dialogCard").innerHTML = '<button class="icon-btn modal-x" data-close="dialogModal" aria-label="关闭">✕</button><h2 style="margin:0 0 4px;font-size:17px">调整余额 · ' + esc(uname) + '</h2><p class="small muted" style="margin:0 0 12px">正数增加余额，负数扣减余额（不会扣成负数）。</p><div class="form-grid"><label>变动金额（元）<input class="input" id="ubDelta" type="number" step="0.1" value="5"></label><label>备注<input class="input" id="ubNote" value="管理员后台调账"></label></div><div class="row gap wrap mt"><button class="btn primary" id="ubSubmit">确认调账</button><button class="btn" data-close="dialogModal">取消</button><span class="form-msg" id="ubMsg" style="margin:0"></span></div>';
          openModal("dialogModal");
          $("#ubSubmit").onclick = function () {
            var n = Number($("#ubDelta").value); if (isNaN(n) || n === 0) { $("#ubMsg").textContent = "请输入非零数字"; $("#ubMsg").className = "form-msg err"; return; }
            var btn = this; btn.disabled = true;
            adminApi("/users/" + uidv + "/balance", { body: { delta: n, note: $("#ubNote").value.trim() || "管理员后台调账" } }).then(function (x) {
              btn.disabled = false;
              if (x.ok) { closeModal("dialogModal"); toast("余额已更新", "ok"); loadAdminUsers(body, S.adminQ); }
              else { $("#ubMsg").textContent = errText(x.data, "调账失败"); $("#ubMsg").className = "form-msg err"; }
            });
          };
        };
      });
    });
  }
  function loadAdminCodes(body) {
    adminApi("/redeem-codes").then(function (r) {
      S.adminCodes = r.ok && Array.isArray(r.data) ? r.data : [];
      var batchHtml = "";
      if (S.adminBatchCodes.length) {
        batchHtml = '<div class="notice" style="align-items:flex-start;flex-wrap:wrap"><div style="flex:1;min-width:200px"><b style="display:block;margin-bottom:5px">本次生成 ' + S.adminBatchCodes.length + ' 个兑换码</b><div class="mono small" style="max-height:92px;overflow:auto;line-height:1.8">' + S.adminBatchCodes.map(function (c) { return esc(c.code); }).join("<br>") + '</div></div><div class="row gap"><button class="btn sm" id="acCopyAll">' + ico("copy") + '复制全部</button><button class="btn sm ghost" id="acHideBatch">收起</button></div></div>';
      }
      body.innerHTML = '<div class="admin-section"><h3>生成兑换码</h3><p class="small muted">数量 = 1 生成单个；数量 2–100 使用批量接口一次生成，可用于活动、社区福利或批量发放。</p>' +
        '<div class="form-grid cols5"><label>面额（元）<input class="input" id="acAmount" type="number" min="0.01" step="0.1" value="5"></label><label>可用次数<input class="input" id="acUses" type="number" min="1" value="1"></label><label>有效天数<input class="input" id="acDays" type="number" min="1" placeholder="永久"></label><label>生成数量<input class="input" id="acCount" type="number" min="1" max="100" value="1"></label><label>备注<input class="input" id="acNote" placeholder="例如 活动奖励"></label></div><div class="row gap wrap mt"><button class="btn primary" id="acCreate">' + ico("plus") + '生成兑换码</button><span class="form-msg" id="acMsg" style="margin:0"></span></div>' + batchHtml + "</div>" +
        '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>兑换码</th><th>面额</th><th>已用 / 上限</th><th>到期</th><th>备注</th><th>状态</th><th></th></tr></thead><tbody>' + (S.adminCodes.length ? S.adminCodes.map(function (c) {
          var valid = c.enabled && c.used_count < c.max_uses;
          return '<tr><td class="mono"><b>' + esc(c.code) + '</b> <button class="btn xs ghost" data-accopy="' + esc(c.code) + '" title="复制">' + ico("copy") + '</button></td><td>¥' + money(c.amount) + "</td><td>" + c.used_count + " / " + c.max_uses + "</td><td>" + (c.expires_at ? fmtTime(c.expires_at) : "永久") + "</td><td>" + esc(c.note || "—") + '</td><td><span class="badge ' + (valid ? "ok" : "") + '">' + (c.enabled ? (c.used_count >= c.max_uses ? "已用完" : "有效") : "停用") + '</span></td><td><button class="btn xs danger" data-acdel="' + c.id + '">' + ico("trash") + "</button></td></tr>";
        }).join("") : '<tr><td colspan="7" class="center muted" style="padding:24px">暂无兑换码</td></tr>') + "</tbody></table></div>";
      $("#acCreate").onclick = function () {
        var count = Number($("#acCount").value || 1);
        if (!(count >= 1 && count <= 100) || Math.floor(count) !== count) { var mm = $("#acMsg"); mm.textContent = "生成数量需为 1–100 的整数"; mm.className = "form-msg err"; mm.style.margin = "0"; return; }
        var amount = Number($("#acAmount").value); if (!(amount > 0)) { var m2 = $("#acMsg"); m2.textContent = "面额必须大于 0"; m2.className = "form-msg err"; m2.style.margin = "0"; return; }
        var base = { amount: amount, max_uses: Math.max(1, Number($("#acUses").value || 1)), note: $("#acNote").value.trim() };
        var d = $("#acDays").value.trim(); if (d) base.expires_in_days = Number(d);
        var btn = $("#acCreate"); btn.disabled = true;
        var req = count > 1 ? adminApi("/redeem-codes/batch", { body: Object.assign({ count: count, prefix: "XK" }, base) }) : adminApi("/redeem-codes", { body: base });
        req.then(function (x) {
          btn.disabled = false;
          if (x.ok) {
            S.adminBatchCodes = count > 1 ? (x.data.codes || []) : [{ code: x.data.code }];
            toast(count > 1 ? "已批量生成 " + S.adminBatchCodes.length + " 个兑换码" : "兑换码已生成", "ok");
            loadAdminCodes(body);
          } else { var m3 = $("#acMsg"); m3.textContent = errText(x.data, "生成失败"); m3.className = "form-msg err"; m3.style.margin = "0"; }
        });
      };
      if ($("#acCopyAll")) $("#acCopyAll").onclick = function () { copy(S.adminBatchCodes.map(function (c) { return c.code; }).join("\n"), "全部兑换码已复制"); };
      if ($("#acHideBatch")) $("#acHideBatch").onclick = function () { S.adminBatchCodes = []; loadAdminCodes(body); };
      $$("[data-accopy]", body).forEach(function (b) { b.onclick = function () { copy(b.dataset.accopy, "兑换码已复制"); }; });
      $$("[data-acdel]", body).forEach(function (b) {
        b.onclick = function () {
          confirmDialog("删除这个兑换码？", "删除后该兑换码立即失效，已兑换的额度不会回退。", "删除", function () {
            return adminApi("/redeem-codes/" + b.dataset.acdel, { method: "DELETE" }).then(function (x) { if (x.ok) { toast("已删除"); loadAdminCodes(body); } else toast(errText(x.data), "err"); });
          }, true);
        };
      });
    });
  }
  function loadAdminSettings(body) {
    adminApi("/settings").then(function (r) {
      if (!r.ok) { body.innerHTML = emptyHtml("加载失败", esc(errText(r.data)), "info"); return; }
      var st = r.data.settings || {}; S.adminSettings = st;
      var meta = (S.health && S.health.meta) || {};
      body.innerHTML = '<div class="admin-section"><h3>站点与文案</h3><p class="small muted">首页、标题与公告会立即生效（刷新页面后展示）。</p><div class="form-grid"><label>站名<input class="input" id="as_relay_name" value="' + esc(st.relay_name || "") + '"></label><label>副标题<input class="input" id="as_tagline" value="' + esc(st.tagline || "") + '"></label><label class="fg-full">首页公告（留空不显示）<input class="input" id="as_announcement" value="' + esc(st.announcement || "") + '"></label><label class="fg-full">服务条款<textarea class="input" id="as_terms" rows="3">' + esc(st.terms || "") + "</textarea></label></div></div>" +
        '<div class="admin-section"><h3>计费</h3><p class="small muted">按千 Token 计价；保存后新调用立即使用新价格。</p><div class="form-grid cols3"><label>输入价格（元 / 千 Token）<input class="input" id="as_price_in" type="number" step="0.0001" min="0" value="' + esc(st.price_in) + '"></label><label>输出价格（元 / 千 Token）<input class="input" id="as_price_out" type="number" step="0.0001" min="0" value="' + esc(st.price_out) + '"></label><label>单次最低扣费（元）<input class="input" id="as_min_charge" type="number" step="0.0001" min="0" value="' + esc(st.min_charge) + '"></label></div></div>' +
        '<div class="admin-section"><h3>签到与增长</h3><p class="small muted">签到额度、注册赠送、邀请奖励与注册开关。</p><div class="form-grid cols3"><label>每日签到额度（元）<input class="input" id="as_daily_checkin_amount" type="number" step="0.1" min="0" value="' + esc(st.daily_checkin_amount) + '"></label><label>新用户注册赠送（元）<input class="input" id="as_new_user_bonus" type="number" step="0.1" min="0" value="' + esc(st.new_user_bonus) + '"></label><label>邀请奖励（双方各得，元）<input class="input" id="as_invite_bonus" type="number" step="0.1" min="0" value="' + esc(st.invite_bonus) + '"></label></div><div class="row between wrap gap mt"><label class="switch"><input type="checkbox" id="as_registration_enabled"' + (st.registration_enabled !== false ? " checked" : "") + '><span class="track"></span><span>开放新用户注册</span></label><span class="small muted">关闭后注册接口返回 403，已注册用户不受影响</span></div></div>' +
        '<div class="row gap wrap"><button class="btn primary" id="asSave">' + ico("check") + '保存全部设置</button><span class="form-msg" id="asMsg" style="margin:0"></span><span class="small faint">当前线上：¥' + money(meta.price_in, 3) + " / ¥" + money(meta.price_out, 3) + " 每千 Token</span></div>";
      $("#asSave").onclick = function () {
        var out = {};
        ["relay_name", "tagline", "announcement", "terms"].forEach(function (k) { out[k] = $("#as_" + k).value; });
        ["price_in", "price_out", "min_charge", "daily_checkin_amount", "new_user_bonus", "invite_bonus"].forEach(function (k) {
          var v = Number($("#as_" + k).value); if (isNaN(v) || v < 0) { out[k] = st[k]; } else out[k] = v;
        });
        out.registration_enabled = $("#as_registration_enabled").checked;
        var btn = this; btn.disabled = true;
        adminApi("/settings", { method: "PUT", body: out }).then(function (x) {
          btn.disabled = false;
          var m = $("#asMsg");
          if (x.ok) { S.adminSettings = x.data.settings; m.textContent = "已保存并生效"; m.className = "form-msg ok"; toast("设置已保存", "ok"); loadHealth(); }
          else { m.textContent = errText(x.data, "保存失败"); m.className = "form-msg err"; }
        });
      };
    });
  }
  function loadAdminUsage(body) {
    adminApi("/usage?limit=200").then(function (r) {
      if (!r.ok) { body.innerHTML = emptyHtml("加载失败", esc(errText(r.data)), "info"); return; }
      var rows = Array.isArray(r.data) ? r.data : [];
      body.innerHTML = '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>时间</th><th>用户</th><th>模型</th><th>线路</th><th>接口</th><th>Tokens</th><th>耗时</th><th>花费</th><th>状态</th></tr></thead><tbody>' + (rows.length ? rows.map(function (u) {
        return '<tr><td>' + fmtTime(u.created_at) + "</td><td>#" + u.user_id + '</td><td class="mono">' + esc(u.model) + "</td><td>" + esc(u.upstream || "—") + '</td><td class="mono tiny">' + esc(u.endpoint || "—") + "</td><td>" + num(u.total_tokens) + "</td><td>" + num(u.latency_ms || 0) + ' ms</td><td>¥' + money(u.cost, 5) + "</td><td>" + esc(u.status || "ok") + "</td></tr>";
      }).join("") : '<tr><td colspan="9" class="center muted" style="padding:24px">暂无调用记录</td></tr>') + "</tbody></table></div>";
    });
  }

  /* ---------- 命令面板 ---------- */
  var VIEW_ICONS = { overview: "grid", models: "box", chat: "chat", keys: "key", usage: "chart", wallet: "wallet", docs: "book", status: "pulse", admin: "gear" };
  function paletteActions() {
    var acts = [];
    Object.keys(META).forEach(function (v) {
      acts.push({ group: "页面", label: META[v][0], sub: META[v][1], icon: VIEW_ICONS[v] || "arrow", run: function () { showView(v); } });
    });
    if (loggedIn()) {
      acts.push({ group: "操作", label: "新建 API Key", sub: "设置名称、额度、有效期与模型白名单", icon: "key", run: openKeyCreate });
      acts.push({ group: "操作", label: "账号设置", sub: "修改邮箱、修改密码、退出登录", icon: "user", run: openAccount });
    } else {
      acts.push({ group: "操作", label: "登录 / 注册", sub: "登录后使用在线对话与 API Key", icon: "user", run: function () { showAuth("login"); } });
    }
    acts.push({ group: "操作", label: "每日签到", sub: "领取今日签到额度", icon: "gift", run: doSignin });
    acts.push({ group: "操作", label: "复制 API Base URL", sub: API + "/v1", icon: "copy", run: function () { copy(API + "/v1", "Base URL 已复制"); } });
    acts.push({ group: "操作", label: "切换主题", sub: "跟随系统 → 浅色 → 深色", icon: "sun", run: cycleTheme });
    if (loggedIn()) acts.push({ group: "操作", label: "退出登录", sub: "清除本机登录态", icon: "logout", run: logout });
    acts.push({ group: "操作", label: "打开 GitHub 仓库", sub: "schvinkk/dsh-xiaokai-token-bank", icon: "external", run: function () { window.open("https://github.com/schvinkk/dsh-xiaokai-token-bank", "_blank", "noopener"); } });
    return acts;
  }
  function buildPalette() {
    var q = (S.paletteQuery || "").trim().toLowerCase();
    var items = paletteActions().filter(function (a) { return !q || (a.label + " " + a.sub + " 模型 页面 操作").toLowerCase().indexOf(q) >= 0 || q.length === 0; });
    // 页面匹配优先保留全部页面；当输入是"模型"关键词时把模型结果放前面
    var models = S.catalog.filter(function (m) {
      if (!q) return S.favs.indexOf(m.id) >= 0 || true;
      return (m.id + " " + (m.name || "") + " " + (m.upstream_model || "") + " " + (m.provider_label || "") + " " + (m.tags || []).join(" ")).toLowerCase().indexOf(q) >= 0;
    });
    var limit = q ? 8 : 5;
    models.slice(0, limit).forEach(function (m) {
      items.push({ group: "模型", label: m.name ? m.name + " · " + m.id : m.id, sub: (m.provider_label || provName(m.provider)) + " · ¥" + money(m.price_in, 3) + "/¥" + money(m.price_out, 3), icon: "box", run: function () { showModelDetail(m.id); } });
    });
    S.paletteItems = items;
    if (S.paletteIndex >= items.length) S.paletteIndex = Math.max(0, items.length - 1);
  }
  function renderPaletteList() {
    buildPalette();
    var list = $("#paletteList"); if (!list) return;
    if (!S.paletteItems.length) { list.innerHTML = '<div class="empty" style="border:0;padding:24px">没有匹配的结果<br><span class="small">换个关键词，或直接输入模型 ID 试试</span></div>'; return; }
    var html = "", lastGroup = "";
    S.paletteItems.forEach(function (it, i) {
      if (it.group !== lastGroup) { html += '<div class="pal-group">' + esc(it.group) + "</div>"; lastGroup = it.group; }
      html += '<div class="pal-item' + (i === S.paletteIndex ? " sel" : "") + '" data-pi="' + i + '"><span class="pi-ic">' + ico(it.icon) + '</span><span class="grow" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(it.label) + '</span><span class="pi-sub">' + esc(it.sub || "") + "</span></div>";
    });
    list.innerHTML = html;
    $$(".pal-item", list).forEach(function (el) {
      el.onmouseenter = function () { S.paletteIndex = Number(el.dataset.pi); $$(".pal-item", list).forEach(function (x) { x.classList.toggle("sel", x === el); }); };
      el.onclick = function () { runPaletteItem(Number(el.dataset.pi)); };
    });
    var sel = $(".pal-item.sel", list); if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: "nearest" });
  }
  function openPalette() {
    S.paletteOpen = true; S.paletteQuery = ""; S.paletteIndex = 0;
    var inp = $("#paletteInput"); if (inp) inp.value = "";
    openModal("palette"); renderPaletteList();
    setTimeout(function () { if (inp) { inp.focus(); } }, 30);
  }
  function closePalette() { S.paletteOpen = false; closeModal("palette"); }
  function runPaletteItem(i) {
    var it = S.paletteItems[i]; if (!it) return;
    closePalette();
    setTimeout(function () { try { it.run(); } catch (e) {} }, 10);
  }
  function bindPalette() {
    var inp = $("#paletteInput"); if (!inp) return;
    inp.oninput = function () { S.paletteQuery = inp.value; S.paletteIndex = 0; renderPaletteList(); };
    inp.onkeydown = function (e) {
      if (e.key === "ArrowDown") { e.preventDefault(); if (S.paletteItems.length) { S.paletteIndex = (S.paletteIndex + 1) % S.paletteItems.length; renderPaletteList(); } }
      else if (e.key === "ArrowUp") { e.preventDefault(); if (S.paletteItems.length) { S.paletteIndex = (S.paletteIndex - 1 + S.paletteItems.length) % S.paletteItems.length; renderPaletteList(); } }
      else if (e.key === "Enter") { e.preventDefault(); runPaletteItem(S.paletteIndex); }
      else if (e.key === "Escape") { e.preventDefault(); closePalette(); }
    };
  }

  /* ---------- 主题 / 全局事件 ---------- */
  function effectiveTheme() {
    if (S.theme === "light" || S.theme === "dark") return S.theme;
    try { return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; } catch (e) { return "dark"; }
  }
  function applyTheme() {
    var eff = effectiveTheme();
    document.documentElement.setAttribute("data-theme", eff);
    document.documentElement.setAttribute("data-theme-pref", S.theme || "system");
    var b = $("#themeBtn"); if (b) { b.innerHTML = S.theme === "system" ? ico("monitor") : S.theme === "dark" ? ico("moon") : ico("sun"); b.title = "主题：" + (S.theme === "system" ? "跟随系统" : S.theme === "dark" ? "深色" : "浅色") + "（点击切换）"; }
  }
  function cycleTheme() {
    S.theme = S.theme === "system" ? "light" : S.theme === "light" ? "dark" : "system";
    store.setRaw("xkb_theme", S.theme); applyTheme();
    toast("主题已切换为：" + (S.theme === "system" ? "跟随系统" : S.theme === "dark" ? "深色" : "浅色"));
  }
  function closeSide() { var sb = $("#sidebar"), sc = $("#scrim"); if (sb) sb.classList.remove("open"); if (sc) sc.classList.remove("show"); }
  function bindGlobal() {
    $$("#nav .nav-item").forEach(function (b) { b.onclick = function () { showView(b.dataset.view); }; });
    $$("#embedNav button, #bottomNav button").forEach(function (b) { b.onclick = function () { showView(b.dataset.view); }; });
    $("#hamburger").onclick = function () { $("#sidebar").classList.add("open"); $("#scrim").classList.add("show"); };
    $("#sideClose").onclick = closeSide; $("#scrim").onclick = closeSide;
    $("#themeBtn").onclick = cycleTheme;
    $("#paletteBtn").onclick = openPalette;
    document.addEventListener("click", function (e) {
      var g = e.target.closest("[data-go]");
      if (g) { var md = g.closest(".modal"); if (md) closeModal(md.id); showView(g.dataset.go); return; }
      var c = e.target.closest("[data-close]"); if (c) { closeModal(c.dataset.close); return; }
      var a = e.target.closest("[data-auth]"); if (a) { showAuth(a.dataset.auth || "login"); return; }
    });
    document.addEventListener("keydown", function (e) {
      if ((e.metaKey || e.ctrlKey) && (e.key || "").toLowerCase() === "k") { e.preventDefault(); if (S.paletteOpen) closePalette(); else openPalette(); return; }
      if (e.key === "Escape") {
        if (S.paletteOpen) { closePalette(); return; }
        var opens = $$(".modal").filter(function (m) { return !m.hidden; });
        if (opens.length) closeModal(opens[opens.length - 1].id);
        return;
      }
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        var t = e.target; if (t && (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable)) return;
        if ($$(".modal").some(function (m) { return !m.hidden; })) return;
        e.preventDefault(); openPalette();
      }
    });
    $$("#authTabs button").forEach(function (b) { b.onclick = function () { setAuthTab(b.dataset.tab); }; });
    var tl = $("#termsLink");
    if (tl) tl.onclick = function () {
      var terms = (S.health && S.health.meta && S.health.meta.terms) || "请合理使用本服务，不要用于违法用途。";
      $("#dialogCard").innerHTML = '<button class="icon-btn modal-x" data-close="dialogModal" aria-label="关闭">✕</button><h2 style="margin:0 0 10px;font-size:17px">服务条款</h2><p class="muted" style="line-height:1.85;white-space:pre-wrap">' + esc(terms) + "</p>";
      openModal("dialogModal");
    };
    $("#loginForm").onsubmit = function (e) {
      e.preventDefault();
      var btn = $("#lgBtn"), msg = $("#authMsg"); btn.disabled = true; msg.textContent = "登录中…"; msg.className = "form-msg";
      api("/auth/login", { body: { username: $("#lgUser").value.trim(), password: $("#lgPass").value } }).then(function (r) {
        btn.disabled = false;
        if (r.ok && r.data.access_token) {
          saveSession(r.data); closeModal("authModal"); $("#loginForm").reset();
          toast("欢迎回来，" + (r.data.username || ""), "ok");
          afterLogin();
          if (r.data.api_key) showNewKey(r.data.api_key, "已为你创建默认 API Key", "服务端检测到你还没有可用的 API Key，已自动创建一把；明文只显示这一次，请立即复制保存。");
        } else { msg.textContent = errText(r.data, "登录失败"); msg.className = "form-msg err"; }
      });
    };
    $("#registerForm").onsubmit = function (e) {
      e.preventDefault();
      var msg = $("#authMsg");
      if (!$("#rgTerms").checked) { msg.textContent = "请先阅读并同意服务条款"; msg.className = "form-msg err"; return; }
      var btn = $("#rgBtn"); btn.disabled = true; msg.textContent = "注册中…"; msg.className = "form-msg";
      var email = $("#rgEmail").value.trim();
      var body = { username: $("#rgUser").value.trim(), email: email, password: $("#rgPass").value, accept_terms: true };
      var ref = $("#rgRef").value.trim(); if (ref) body.ref = ref;
      api("/auth/register", { body: body }).then(function (r) {
        btn.disabled = false;
        if (r.ok && r.data.access_token) {
          S.email = email; saveSession(r.data); closeModal("authModal"); $("#registerForm").reset(); S.pendingRef = "";
          toast("注册成功，已自动登录", "ok");
          afterLogin();
          if (r.data.api_key) showNewKey(r.data.api_key, "注册成功，这是你的默认 API Key", "明文只显示这一次，请立即复制保存；之后可在「API Key」页随时轮换或创建新的 Key。");
        } else { msg.textContent = errText(r.data, "注册失败"); msg.className = "form-msg err"; }
      });
    };
    window.addEventListener("hashchange", function () {
      var hv = (location.hash || "").replace(/^#\/?/, ""); if (META[hv] && hv !== S.view) showView(hv, { sync: false });
    });
    try { if (window.matchMedia) { var mq = window.matchMedia("(prefers-color-scheme: dark)"); if (mq.addEventListener) mq.addEventListener("change", function () { if (S.theme === "system") applyTheme(); }); } } catch (e) {}
    bindPalette();
  }

  /* ---------- 启动 ---------- */
  function boot() {
    if (EMBED) document.body.classList.add("embed-mode");
    S.theme = store.raw("xkb_theme") || "system";
    applyTheme(); bindGlobal(); applyAuthUI();
    if (S.pendingRef) { var rr = $("#rgRef"); if (rr) rr.value = S.pendingRef; }
    loadHealth().then(function () { setAuthTab($("#registerForm") && !$("#registerForm").hidden ? "register" : "login", true); });
    loadModels();
    if (loggedIn()) { loadMe(); loadBalance(); loadKeys(); loadUsage(true); loadWallet(); }
    var initial = "overview";
    try { var hv = (location.hash || "").replace(/^#\/?/, ""); if (META[hv]) initial = hv; } catch (e) {}
    showView(initial, { sync: !EMBED, scroll: false });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
