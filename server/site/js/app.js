/* 小K 模型中转站 v1.0 · 单页应用（零依赖，无构建） */
(function () {
  "use strict";
  var CFG = window.SITE_CONFIG || { BASE: window.location.origin, PREFIX: "/ai" };
  var API = (CFG.BASE || "") + CFG.PREFIX;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var store = { get: function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }, raw: function (k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }, setRaw: function (k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} } };
  var money = function (n, d) { return Number(n || 0).toFixed(d == null ? 2 : d); };
  var fmtTime = function (s) { if (!s) return "—"; var d = new Date(s.indexOf && s.indexOf("T") < 0 && s.indexOf(" ") > 0 ? s.replace(" ", "T") + "Z" : s); if (isNaN(d)) return String(s); var p = function (x) { return x < 10 ? "0" + x : x; }; return (d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes()); };
  var TAG = { reasoning: "推理", vision: "多模态", coding: "代码", fast: "极速", general: "通用" };
  var TAGCLS = { reasoning: "brand", vision: "warn", coding: "ok", fast: "brand", general: "" };
  var PROVIDER = { nvidia: "NVIDIA", amd: "AMD Radeon", dsh: "DSH 本机", deepseek: "DeepSeek", zhipu: "智谱", qwen: "通义千问" };

  var S = {
    key: store.raw("proxy_key"), user: store.raw("proxy_user"), userId: store.raw("proxy_uid"),
    view: "overview", health: null, models: [], catalog: [], keys: [], balance: 0, binfo: null,
    usage: [], summary: null, tx: [], adminKey: store.raw("xkb_admin_key"),
    modelFilter: { q: "", provider: "", tag: "" }, chat: store.get("xkb_chat_v1", { model: "", effort: "", temp: 0.7, sys: "", msgs: [] }),
    streaming: false, abort: null, loading: {}, adminTab: "stats", adminUsers: null, adminCodes: [], adminSettings: null, adminUsage: [], adminStats: null
  };

  function headers(json, extra) { var h = {}; if (json) h["Content-Type"] = "application/json"; if (S.key) h.Authorization = "Bearer " + S.key; if (extra) Object.keys(extra).forEach(function (k) { h[k] = extra[k]; }); return h; }
  function api(path, opts) {
    opts = opts || {};
    var init = { method: opts.method || (opts.body !== undefined ? "POST" : "GET"), headers: headers(opts.body !== undefined && !(opts.body instanceof FormData), opts.headers) };
    if (opts.body !== undefined) init.body = opts.body instanceof FormData ? opts.body : JSON.stringify(opts.body);
    if (opts.signal) init.signal = opts.signal;
    return fetch(API + path, init).then(function (res) {
      return res.text().then(function (txt) {
        var data; try { data = txt ? JSON.parse(txt) : {}; } catch (e) { data = { raw: txt }; }
        return { ok: res.ok, status: res.status, data: data, res: res };
      });
    }).catch(function (e) { return { ok: false, status: 0, data: { detail: opts.signal && opts.signal.aborted ? "已停止" : "网络错误，请检查服务是否在线" } }; });
  }
  function adminApi(path, opts) {
    opts = opts || {};
    return api("/admin" + path, { method: opts.method, body: opts.body, headers: { "X-Admin-Key": S.adminKey, "Content-Type": "application/json" } });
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
  function toast(msg, kind) { var w = $("#toasts"); if (!w) return; var el = document.createElement("div"); el.className = "toast " + (kind || ""); el.textContent = msg; w.appendChild(el); setTimeout(function () { el.style.opacity = "0"; el.style.transform = "translateY(6px)"; setTimeout(function () { el.remove(); }, 250); }, 2600); }
  function copy(text, okMsg) {
    var done = function () { toast(okMsg || "已复制到剪贴板", "ok"); };
    if (navigator.clipboard && window.isSecureContext) { navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); }); }
    else { fallbackCopy(text); done(); }
  }
  function fallbackCopy(text) { var ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); } catch (e) {} ta.remove(); }
  function openModal(id) { var m = $("#" + id); if (m) m.hidden = false; document.body.style.overflow = "hidden"; }
  function closeModal(id) { var m = $("#" + id); if (m) m.hidden = true; if (!$$(".modal").some(function (x) { return !x.hidden; })) document.body.style.overflow = ""; }
  function md(src) {
    var text = String(src || "");
    var blocks = [];
    text = text.replace(/```([\w+#.-]*)\n?([\s\S]*?)```/g, function (m, lang, code) { blocks.push('<pre><code>' + esc(code) + "</code></pre>"); return "\u0000B" + (blocks.length - 1) + "\u0000"; });
    text = esc(text);
    text = text.replace(/^###\s+(.+)$/gm, "<h3>$1</h3>").replace(/^##\s+(.+)$/gm, "<h2>$1</h2>").replace(/^#\s+(.+)$/gm, "<h2>$1</h2>");
    text = text.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/`([^`\n]+)`/g, "<code>$1</code>");
    text = text.replace(/^[-*]\s+(.+)$/gm, "<li>$1</li>").replace(/(<li>[\s\S]*?<\/li>)\n?(?![<]*li>)/g, function (m) { return "<ul>" + m + "</ul>"; });
    text = text.replace(/\n/g, "<br>");
    text = text.replace(/\u0000B(\d+)\u0000/g, function (m, i) { return blocks[Number(i)]; });
    return text;
  }
  function tagsHtml(tags) { return (tags || []).map(function (t) { return '<span class="badge ' + (TAGCLS[t] || "") + '">' + (TAG[t] || esc(t)) + "</span>"; }).join(" "); }
  function providerDot(p) { return '<span class="provider-dot ' + esc(p) + '"></span>'; }
  function statusBadge(st) { if (st === "available") return '<span class="badge ok">可用</span>'; if (st === "degraded") return '<span class="badge warn">降级</span>'; return '<span class="badge err">不可用</span>'; }

  /* ---------- 登录态 ---------- */
  function loggedIn() { return !!S.key; }
  function saveSession(r) {
    S.key = r.api_key || ""; S.user = r.username || ""; if (r.user_id) S.userId = String(r.user_id);
    store.setRaw("proxy_key", S.key); store.setRaw("proxy_user", S.user); store.setRaw("proxy_uid", S.userId);
    try { if (S.key) localStorage.setItem("xz_acct", JSON.stringify({ key: S.key, username: S.user, userId: S.userId || null })); else localStorage.removeItem("xz_acct"); } catch (e) {}
    if (r.balance != null) { S.balance = Number(r.balance); }
    applyAuthUI();
  }
  function logout() { S.key = ""; S.user = ""; S.userId = ""; S.balance = 0; S.keys = []; S.usage = []; S.summary = null; S.tx = []; store.setRaw("proxy_key", ""); store.setRaw("proxy_user", ""); store.setRaw("proxy_uid", ""); try { localStorage.removeItem("xz_acct"); } catch (e) {} applyAuthUI(); showView("overview"); toast("已退出登录"); }
  function applyAuthUI() {
    document.body.classList.toggle("logged-in", loggedIn()); document.body.classList.toggle("logged-out", !loggedIn());
    var side = $("#sideUser"), area = $("#authArea"), topBal = $("#topBalance");
    if (side) {
      if (loggedIn()) side.innerHTML = '<div class="uc-row"><div class="avatar">' + esc((S.user || "?")[0].toUpperCase()) + '</div><div class="grow"><b>' + esc(S.user) + '</b><small>已登录</small></div></div><div class="uc-bal"><span>账户余额</span><b>¥' + money(S.balance) + '</b></div><button class="btn sm ghost block mt" id="sideLogout">退出登录</button>';
      else side.innerHTML = '<div class="uc-row"><div class="avatar">?</div><div class="grow"><b>未登录</b><small style="color:var(--muted)">登录后开始调用</small></div></div><button class="btn primary sm block mt" id="sideLogin">登录 / 注册</button>';
    }
    if (area) area.innerHTML = loggedIn() ? '<button class="btn sm ghost" id="topLogout">退出</button>' : '<button class="btn sm primary" id="topLogin">登录</button>';
    if (topBal) { topBal.hidden = !loggedIn(); topBal.textContent = "余额 ¥" + money(S.balance); }
    ["sideLogin", "topLogin"].forEach(function (id) { var el = $("#" + id); if (el) el.onclick = function () { showAuth("login"); }; });
    ["sideLogout", "topLogout"].forEach(function (id) { var el = $("#" + id); if (el) el.onclick = logout; });
  }
  function showAuth(tab) { closeModal("authModal"); openModal("authModal"); setAuthTab(tab || "login"); $("#authMsg").textContent = ""; }
  function setAuthTab(tab) {
    $$("#authTabs button").forEach(function (b) { b.classList.toggle("on", b.dataset.tab === tab); });
    $("#loginForm").hidden = tab !== "login"; $("#registerForm").hidden = tab !== "register";
    $("#authModalTitle").textContent = tab === "register" ? "创建你的账号" : "欢迎回来";
  }
  function afterLogin() { loadBalance(); loadKeys(); loadModels(); showView(S.view === "keys" || S.view === "usage" || S.view === "wallet" || S.view === "chat" ? S.view : "overview"); }

  /* ---------- 数据加载 ---------- */
  function loadHealth() {
    return api("/health").then(function (r) {
      if (!r.ok) { S.health = null; setStatus(false, "服务未连接"); return; }
      S.health = r.data; var meta = r.data.meta || {};
      if (meta.name) { $("#brandName").textContent = meta.name; document.title = meta.name + " · Token 计费大模型中转"; }
      if (meta.terms) $("#rgTermsText").textContent = "我已阅读并同意服务条款：" + meta.terms;
      var ups = (r.data.upstreams || []).filter(function (u) { return u.enabled && u.has_key; });
      setStatus(!!r.data.ok, ups.length ? "上游在线 · " + ups.map(function (u) { return (PROVIDER[u.name] || u.name); }).join(" / ") : "暂无可用上游");
      if (S.view === "overview" || S.view === "status" || S.view === "models") renderCurrent();
    });
  }
  function setStatus(ok, text) { var p = $("#sideStatus .dot"); if (p) p.className = "dot " + (ok ? "ok" : "err"); var t = $("#sideStatusText"); if (t) t.textContent = text; }
  function loadBalance() { if (!S.key) return; api("/auth/balance").then(function (r) { if (r.ok) { S.balance = Number(r.data.balance || 0); S.binfo = r.data; applyAuthUI(); if (S.view === "wallet" || S.view === "overview") renderCurrent(); } else if (r.status === 401) { logout(); } }); }
  function loadModels() {
    return Promise.all([api("/v1/catalog"), api("/v1/models")]).then(function (rs) {
      if (rs[0].ok && Array.isArray(rs[0].data.data)) S.catalog = rs[0].data.data;
      if (rs[1].ok && Array.isArray(rs[1].data.data)) {
        S.models = rs[1].data.data;
        if (!S.chat.model && S.models.length) { var first = S.models.filter(function (m) { return m.status !== "unavailable"; })[0] || S.models[0]; S.chat.model = first.id; }
      }
      if (S.view === "overview" || S.view === "models" || S.view === "chat" || S.view === "docs") renderCurrent();
    });
  }
  function loadKeys() { if (!S.key) return Promise.resolve(); return api("/auth/keys").then(function (r) { if (r.ok) S.keys = Array.isArray(r.data) ? r.data : []; if (S.view === "keys" || S.view === "wallet") renderCurrent(); }); }
  function loadUsage() {
    if (!S.key) return Promise.resolve();
    return Promise.all([api("/auth/usage?limit=100"), api("/auth/usage/summary?days=30")]).then(function (rs) {
      if (rs[0].ok && Array.isArray(rs[0].data)) S.usage = rs[0].data;
      if (rs[1].ok) S.summary = rs[1].data;
      if (S.view === "usage" || S.view === "overview") renderCurrent();
    });
  }
  function loadWallet() { if (!S.key) return Promise.resolve(); return Promise.all([api("/auth/balance"), api("/auth/transactions?limit=50")]).then(function (rs) { if (rs[0].ok) { S.balance = Number(rs[0].data.balance || 0); S.binfo = rs[0].data; applyAuthUI(); } if (rs[1].ok && Array.isArray(rs[1].data)) S.tx = rs[1].data; if (S.view === "wallet") renderCurrent(); }); }

  /* ---------- 视图切换 ---------- */
  var META = {
    overview: ["总览", "一个 Key，调用 NVIDIA / AMD / 本机 DSH 全部模型"],
    models: ["模型广场", "按线路、能力与关键词筛选，找到最适合的模型"],
    chat: ["在线对话", "流式输出 · 多模型即时切换 · 对话只存在你的浏览器"],
    keys: ["API Key", "额度、有效期、可用模型独立控制，明文仅显示一次"],
    usage: ["用量统计", "按日 / 模型 / 线路查看调用与花费"],
    wallet: ["额度中心", "每日签到、兑换码、余额流水"],
    docs: ["接入文档", "OpenAI / Anthropic 双协议，一键复制客户端配置"],
    status: ["服务状态", "上游线路探测与管理入口"],
    admin: ["管理后台", "用户、兑换码、计费与系统设置"]
  };
  function showView(name) {
    if (!META[name]) name = "overview"; S.view = name;
    $$(".view").forEach(function (v) { v.classList.toggle("active", v.id === "view-" + name); });
    $$("#nav .nav-item").forEach(function (b) { b.classList.toggle("active", b.dataset.view === name); });
    $("#pageTitle").textContent = META[name][0]; $("#pageSub").textContent = META[name][1];
    closeSide(); renderCurrent(); window.scrollTo(0, 0);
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
  function renderOverview() {
    var el = $("#view-overview"); if (!el) return;
    var meta = (S.health && S.health.meta) || {}; var ups = (S.health && S.health.upstreams) || [];
    var okModels = S.catalog.filter(function (m) { return m.is_alias !== false && m.status !== "unavailable"; }).length;
    var pretty = S.catalog.filter(function (m) { return m.is_alias; });
    var html = "";
    if (meta.announcement) html += '<div class="card mb" style="border-color:rgba(251,191,36,.35);background:rgba(251,191,36,.07)"><b>📢 公告</b> <span class="muted">' + esc(meta.announcement) + "</span></div>";
    html += '<div class="hero"><span class="eyebrow"><span class="dot ' + (S.health && S.health.ok ? "ok" : "err") + '"></span>' + (S.health && S.health.ok ? "服务在线" : "服务检测中") + " · v" + esc((S.health && S.health.version) || "1.0.0") + '</span>';
    html += '<h2>' + (loggedIn() ? "欢迎回来，" + esc(S.user) + "。<br>" : "一个 Key，<br>") + '接入 <span class="grad">全部主流模型</span></h2>';
    html += '<p class="lede">' + esc(meta.tagline || "同时聚合 NVIDIA、AMD Radeon 与本机 DSH 线路，兼容 OpenAI 与 Anthropic 协议。按 Token 透明计费，每一次调用都有据可查。") + '</p>';
    html += '<div class="hero-actions">' + (loggedIn() ? '<button class="btn primary" data-go="chat">✦ 开始对话</button><button class="btn" data-go="keys">创建 API Key</button><button class="btn ghost" data-go="models">浏览模型广场</button>' : '<button class="btn primary" id="heroReg">免费注册 · 领取额度</button><button class="btn" id="heroLogin">已有账号，登录</button><button class="btn ghost" data-go="models">先看看模型</button>') + "</div>";
    html += '<div class="hero-stats"><div><b>' + pretty.length + '</b><small>品牌模型</small></div><div><b>' + okModels + '</b><small>当前可用</small></div><div><b>¥' + money(meta.price_in != null ? meta.price_in : 0.002, 3) + ' / ¥' + money(meta.price_out != null ? meta.price_out : 0.008, 3) + '</b><small>输入 / 输出（每千 Token）</small></div><div><b>¥' + money(meta.daily_checkin_amount != null ? meta.daily_checkin_amount : 1) + '</b><small>每日签到额度</small></div></div></div>';
    if (loggedIn()) {
      html += '<div class="grid g4">';
      html += statCard("账户余额", "¥" + money(S.balance), "签到与兑换可增加额度");
      html += statCard("API Key", String(S.keys.length), S.keys.filter(function (k) { return k.is_active; }).length + " 个启用中");
      html += statCard("近 30 天请求", S.summary ? String(S.summary.total_requests) : "—", S.summary ? "消耗 " + Number(S.summary.total_tokens).toLocaleString() + " tokens" : "加载中");
      html += statCard("近 30 天花费", "¥" + money(S.summary ? S.summary.total_cost : 0, 4), "单价透明，无隐藏费用");
      html += "</div>";
    } else {
      html += '<div class="grid g3">' + featureCard("🔑", "双协议兼容", "OpenAI Chat Completions 与 Anthropic Messages 两套接口，Cherry Studio、Chatbox、Claude Code、Cursor 等客户端直接接入。") + featureCard("🛰️", "多上游自动容灾", "NVIDIA、AMD Radeon、本机 DSH 网关统一调度，上游临时故障自动切换，并返回可见的线路与费用响应头。") + featureCard("🧾", "透明计费与限额", "输入输出分开计价、最低扣费可配置；每个 Key 可单独设置额度、有效期与允许模型，并发下也不会超扣。") + "</div>";
    }
    html += '<div class="section-head"><div><h2>精选模型</h2><p>按能力标签快速挑一个，点开即可看到线路与说明</p></div><button class="btn sm ghost" data-go="models">查看全部 ' + pretty.length + " 个 →</button></div>";
    html += '<div class="model-grid">' + pretty.slice(0, 8).map(modelCardHtml).join("") + "</div>";
    html += '<div class="section-head"><div><h2>接入只需三步</h2><p>从注册到跑通第一条请求，通常不到两分钟</p></div></div>';
    html += '<div class="grid g3">' + featureCard("1", "注册并领取 Key", "登录后自动获得默认 Key；也可以在「API Key」页按用途创建多把 Key，分别设置额度与有效期。") + featureCard("2", "替换 Base URL", "把客户端的 API 地址改为 <span class='mono'>" + esc(API) + "/v1</span>，填入你的 <span class='mono'>sk_proxy_…</span> Key。") + featureCard("3", "开始调用", "不确定选哪个模型？去「模型广场」看标签，或直接打开「在线对话」先试试效果。") + "</div>";
    html += '<div class="section-head"><div><h2>上游线路</h2><p>实际可用性以服务状态页探测结果为准</p></div><button class="btn sm ghost" data-go="status">查看详细状态 →</button></div>';
    html += '<div class="status-grid">' + ups.map(function (u) { return '<div class="up-card"><div class="uc-head"><h4>' + providerDot(u.name) + (PROVIDER[u.name] || esc(u.name)) + '</h4><span class="badge ' + (u.has_key && u.enabled ? "ok" : "err") + '">' + (u.has_key && u.enabled ? "已配置" : "未配置") + '</span></div><p class="muted small" style="margin:8px 0 0">' + (u.model_count || 0) + " 个模型 · " + esc(u.base_url || "") + "</p></div>"; }).join("") + "</div>";
    el.innerHTML = html;
    $$("[data-go]", el).forEach(function (b) { b.onclick = function () { showView(b.dataset.go); }; });
    bindModelCards(el);
    if ($("#heroReg")) $("#heroReg").onclick = function () { showAuth("register"); };
    if ($("#heroLogin")) $("#heroLogin").onclick = function () { showAuth("login"); };
  }
  function statCard(k, v, s) { return '<div class="stat"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="s">' + s + "</div></div>"; }
  function featureCard(icon, title, desc) { return '<div class="card"><div style="font-size:18px;font-weight:800;color:var(--brand);margin-bottom:8px">' + icon + '</div><b>' + title + '</b><p class="muted small" style="margin:6px 0 0;line-height:1.75">' + desc + "</p></div>"; }
  function modelCardHtml(m) {
    return '<div class="model-card" data-mid="' + esc(m.id) + '"><div class="mc-top"><div class="grow"><b>' + esc(m.name || m.id) + '</b><div class="id">' + esc(m.id) + '</div></div>' + statusBadge(m.status || "available") + '</div><div class="desc">' + esc(m.description || (m.is_alias === false ? "上游原始模型，可直接以该 ID 调用" : "品牌路由模型")) + '</div><div style="display:flex;gap:5px;flex-wrap:wrap">' + tagsHtml(m.tags) + '</div><div class="mc-foot"><span>' + providerDot(m.provider) + esc(m.provider_label || PROVIDER[m.provider] || m.provider || "auto") + '</span><span>¥' + money(m.price_in, 3) + '/' + money(m.price_out, 3) + ' 千T</span></div></div>';
  }
  function bindModelCards(root) { $$(".model-card", root).forEach(function (c) { c.onclick = function () { showModelDetail(c.dataset.mid); }; }); }
  function showModelDetail(id) {
    var m = S.catalog.filter(function (x) { return x.id === id; })[0] || S.models.filter(function (x) { return x.id === id; })[0]; if (!m) return;
    $("#dialogCard").innerHTML = '<button class="icon-btn modal-x" data-close="dialogModal" aria-label="关闭">✕</button><div class="row gap wrap" style="padding-right:30px"><h2 style="margin:0">' + esc(m.name || m.id) + "</h2>" + statusBadge(m.status || "available") + '</div><p class="mono faint small" style="margin:6px 0 12px">' + esc(m.id) + '</p><p class="muted">' + esc(m.description || "可直接调用") + '</p><div class="tbl-wrap" style="margin:12px 0"><table class="tbl" style="min-width:0"><tbody><tr><th>线路</th><td>' + esc(m.provider_label || PROVIDER[m.provider] || m.provider || "auto") + '</td></tr>' + (m.upstream_model ? '<tr><th>上游模型</th><td class="mono">' + esc(m.upstream_model) + "</td></tr>" : "") + '<tr><th>计费</th><td>输入 ¥' + money(m.price_in, 3) + " / 输出 ¥" + money(m.price_out, 3) + ' 每千 Token</td></tr><tr><th>能力</th><td>' + tagsHtml(m.tags) + "</td></tr></tbody></table></div>";
    $("#dialogCard").innerHTML += '<div class="row gap wrap"><button class="btn primary" id="mdChat">用此模型对话</button><button class="btn" id="mdCopy">复制模型 ID</button></div>';
    openModal("dialogModal");
    $("#mdChat").onclick = function () { S.chat.model = m.id; closeModal("dialogModal"); showView("chat"); };
    $("#mdCopy").onclick = function () { copy(m.id, "模型 ID 已复制"); };
  }

  /* ---------- 模型广场 ---------- */
  function renderModels() {
    var el = $("#view-models"); if (!el) return;
    var f = S.modelFilter; var list = S.catalog.filter(function (m) {
      if (f.provider && m.provider !== f.provider) return false;
      if (f.tag && (m.tags || []).indexOf(f.tag) < 0) return false;
      if (f.q) { var q = f.q.toLowerCase(); if ((m.id + " " + (m.name || "") + " " + (m.upstream_model || "")).toLowerCase().indexOf(q) < 0) return false; }
      return true; });
    var providers = Array.from(new Set(S.catalog.map(function (m) { return m.provider; }).filter(Boolean)));
    el.innerHTML = '<div class="filters"><input class="input" id="mfQ" placeholder="搜索模型名、ID 或上游模型…" value="' + esc(f.q) + '"><select id="mfProv"><option value="">全部线路</option>' + providers.map(function (p) { return '<option value="' + esc(p) + '" ' + (f.provider === p ? "selected" : "") + ">" + esc(PROVIDER[p] || p) + "</option>"; }).join("") + '</select><select id="mfTag"><option value="">全部能力</option>' + Object.keys(TAG).map(function (t) { return '<option value="' + t + '" ' + (f.tag === t ? "selected" : "") + ">" + TAG[t] + "</option>"; }).join("") + '</select><button class="btn ghost sm" id="mfClear">重置</button><span class="badge" style="margin-left:auto">共 ' + list.length + " 个</span></div>";
    el.innerHTML += list.length ? '<div class="model-grid">' + list.map(modelCardHtml).join("") + "</div>" : '<div class="empty"><b>没有匹配的模型</b>换个关键词或清除筛选条件再试试</div>';
    var q = $("#mfQ"); q.oninput = function () { f.q = q.value; var pos = q.selectionStart; renderModels(); var nq = $("#mfQ"); nq.focus(); try { nq.setSelectionRange(pos, pos); } catch (e) {} };
    $("#mfProv").onchange = function () { f.provider = this.value; renderModels(); }; $("#mfTag").onchange = function () { f.tag = this.value; renderModels(); };
    $("#mfClear").onclick = function () { S.modelFilter = { q: "", provider: "", tag: "" }; renderModels(); };
    bindModelCards(el);
  }

  /* ---------- 在线对话 ---------- */
  function modelOptions() { return S.models.filter(function (m) { return m.status !== "unavailable"; }).map(function (m) { return '<option value="' + esc(m.id) + '">' + esc(m.name ? m.name + " · " + m.id : m.id) + "</option>"; }).join(""); }
  function renderChat() {
    var el = $("#view-chat"); if (!el) return;
    if (!loggedIn()) { el.innerHTML = '<div class="empty" style="padding:70px 20px"><b>登录后即可在线对话</b>对话内容会实时通过中转站转发，上下文只保存在你的浏览器里。<div style="margin-top:14px"><button class="btn primary" id="chatLogin">登录 / 注册</button></div></div>'; $("#chatLogin").onclick = function () { showAuth("login"); }; return; }
    el.innerHTML = '<div class="chat-wrap"><div class="card chat-card"><div class="chat-head"><select id="chatModel" aria-label="选择模型"><option value="">加载模型中…</option>' + modelOptions() + '</select><span class="badge" id="chatState">就绪</span><span class="grow"></span><button class="btn sm ghost" id="chatClear">清空对话</button></div><div class="chat-body" id="chatBody"></div><div class="composer"><textarea id="chatInput" rows="1" placeholder="输入消息…（Enter 发送，Shift+Enter 换行）"></textarea><button class="btn primary send" id="chatSend">发送</button></div></div><div class="chat-side"><div class="card"><b>对话参数</b><div class="param"><span>思考强度 <span class="mono" id="effVal">' + esc(S.chat.effort || "默认") + '</span></span><select id="chatEffort"><option value="">默认</option><option value="low">low · 快速思考</option><option value="medium">medium</option><option value="high">high · 深度思考</option></select></div><div class="param"><span>温度 <span class="mono" id="tempVal">' + S.chat.temp + '</span></span><input type="range" id="chatTemp" min="0" max="1.5" step="0.1" value="' + S.chat.temp + '"></div><div class="param"><span>系统提示词（可选）</span><textarea id="chatSys" rows="3" placeholder="例如：你是一位严谨的论文审稿人">' + esc(S.chat.sys || "") + "</textarea></div></div><div class='card'><b>小提示</b><p class='muted small' style='margin:6px 0 0;line-height:1.75'>切换模型不会清空当前对话；刷新页面前对话会自动保存。需要对比两个模型时，可以复制问题分别提问。</p></div></div></div>";
    var sel = $("#chatModel"); if (S.chat.model) sel.value = S.chat.model; if (!sel.value && sel.options.length > 1) { sel.selectedIndex = 1; S.chat.model = sel.value; }
    sel.onchange = function () { S.chat.model = this.value; };
    $("#chatEffort").value = S.chat.effort || ""; $("#chatEffort").onchange = function () { S.chat.effort = this.value; $("#effVal").textContent = this.value || "默认"; };
    $("#chatTemp").oninput = function () { S.chat.temp = Number(this.value); $("#tempVal").textContent = this.value; };
    $("#chatSys").oninput = function () { S.chat.sys = this.value; };
    $("#chatClear").onclick = function () { S.chat.msgs = []; saveChat(); renderChat(); };
    var input = $("#chatInput"); input.oninput = function () { this.style.height = "auto"; this.style.height = Math.min(this.scrollHeight, 150) + "px"; };
    input.onkeydown = function (e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendChat(); } };
    $("#chatSend").onclick = function () { if (S.streaming) { if (S.abort) S.abort.abort(); } else sendChat(); };
    renderMessages();
  }
  function saveChat() { store.set("xkb_chat_v1", S.chat); }
  function renderMessages() {
    var body = $("#chatBody"); if (!body) return;
    if (!S.chat.msgs.length) {
      body.innerHTML = '<div class="empty-chat"><div style="font-size:28px">✦</div><b>有什么可以帮你？</b><p class="muted small">当前模型：' + esc(S.chat.model || "未选择") + '</p><div class="sug"><button data-sug="用三句话解释什么是大模型中转站，以及它能帮我做什么">用三句话解释什么是大模型中转站</button><button data-sug="帮我写一个 Python 脚本，读取 CSV 并统计每个城市的平均分">用 Python 写一个 CSV 统计脚本</button><button data-sug="把下面这段话润色得更简洁专业：我们打算在下周开会讨论新的方案。">润色一段文字</button></div></div>';
      $$(".sug button", body).forEach(function (b) { b.onclick = function () { $("#chatInput").value = b.dataset.sug; sendChat(); }; });
      return;
    }
    body.innerHTML = S.chat.msgs.map(function (m, i) {
      var content = m.role === "assistant" ? (m.content ? md(m.content) : (m.pending ? '<span class="spinner"></span> 正在思考…' : "")) : esc(m.content).replace(/\n/g, "<br>");
      return '<div class="msg ' + m.role + '"><div class="av">' + (m.role === "user" ? "我" : "K") + '</div><div class="bubble">' + content + (m.error ? '<div class="small" style="color:var(--err);margin-top:6px">' + esc(m.error) + "</div>" : "") + "</div></div>";
    }).join("");
    body.scrollTop = body.scrollHeight;
  }
  function sendChat() {
    if (S.streaming) return; var input = $("#chatInput"); var text = (input.value || "").trim(); if (!text) return; if (!S.chat.model) { toast("请先选择模型", "err"); return; }
    input.value = ""; input.style.height = "auto"; S.chat.msgs.push({ role: "user", content: text }); var assistant = { role: "assistant", content: "", pending: true }; S.chat.msgs.push(assistant); saveChat(); renderMessages();
    var msgs = [{ role: "system", content: S.chat.sys || "You are a helpful assistant." }];
    if (!S.chat.sys) msgs = [];
    S.chat.msgs.slice(0, -1).forEach(function (m) { if (m.content && !m.error) msgs.push({ role: m.role, content: m.content }); });
    var payload = { model: S.chat.model, messages: msgs, stream: true, temperature: S.chat.temp }; if (S.chat.effort) payload.reasoning_effort = S.chat.effort;
    S.streaming = true; S.abort = new AbortController(); $("#chatSend").textContent = "停止"; $("#chatState").textContent = "生成中"; $("#chatState").className = "badge brand";
    fetch(API + "/v1/chat/completions", { method: "POST", headers: headers(true), body: JSON.stringify(payload), signal: S.abort.signal }).then(function (res) {
      if (!res.ok) { return res.text().then(function (t) { var d; try { d = JSON.parse(t); } catch (e) { d = { raw: t }; } throw new Error(errText(d, "请求失败（HTTP " + res.status + "）")); }); }
      var reader = res.body.getReader(), dec = new TextDecoder(), buf = "";
      function pump() { return reader.read().then(function (r) { if (r.done) return; buf += dec.decode(r.value, { stream: true }); var lines = buf.split("\n"); buf = lines.pop(); lines.forEach(function (line) { line = line.trim(); if (line.indexOf("data:") !== 0) return; var raw = line.slice(5).trim(); if (!raw || raw === "[DONE]") return; try { var obj = JSON.parse(raw); if (obj.error) { assistant.error = obj.error.message || "上游错误"; return; } var ch = (obj.choices || [])[0]; if (ch && ch.delta && typeof ch.delta.content === "string") { assistant.content += ch.delta.content; assistant.pending = false; renderMessages(); } } catch (e) {} }); return pump(); }); }
      return pump();
    }).catch(function (e) { if (e && e.name === "AbortError") { if (!assistant.content) assistant.error = "已停止生成"; } else { assistant.error = e && e.message ? e.message : "请求失败"; } }).then(function () {
      assistant.pending = false; S.streaming = false; S.abort = null; saveChat(); var send = $("#chatSend"); if (send) send.textContent = "发送"; var st = $("#chatState"); if (st) { st.textContent = assistant.error ? "出错" : "就绪"; st.className = "badge " + (assistant.error ? "err" : ""); } renderMessages(); loadBalance(); loadUsage();
    });
  }

  /* ---------- API Key ---------- */
  function renderKeys() {
    var el = $("#view-keys"); if (!el) return;
    if (!loggedIn()) { el.innerHTML = '<div class="empty" style="padding:70px 20px"><b>登录后管理 API Key</b>支持多 Key、独立额度、有效期与允许模型。<div style="margin-top:14px"><button class="btn primary" id="keysLogin">登录 / 注册</button></div></div>'; $("#keysLogin").onclick = function () { showAuth("login"); }; return; }
    var modelOpts = '<option value="">不限制模型</option>' + S.catalog.filter(function (m) { return m.is_alias !== false; }).map(function (m) { return '<option value="' + esc(m.id) + '">' + esc(m.name || m.id) + "</option>"; }).join("");
    var html = '<div class="card mb"><div class="row between wrap gap"><div><b>创建新的 API Key</b><p class="muted small" style="margin:2px 0 0">每一把 Key 独立计费归属，可单独限额与停用；明文只在创建时展示一次。</p></div></div><div class="grid g4 mt" style="grid-template-columns:1.2fr .8fr .8fr 1.2fr auto;align-items:end"><label class="small muted">名称<input class="input" id="nkName" placeholder="如 chatbox / claude-code"></label><label class="small muted">有效天数<input class="input" id="nkDays" type="number" min="1" placeholder="永久"></label><label class="small muted">额度上限（元）<input class="input" id="nkQuota" type="number" min="0" step="0.1" placeholder="不限"></label><label class="small muted">允许模型<select id="nkModels">' + modelOpts + '</select></label><button class="btn primary" id="nkCreate">创建 Key</button></div><p class="small muted" style="margin:8px 0 0">未登录时只展示默认 Key；登录后每次登录会轮换默认 Key 的明文。</p></div>';
    html += '<div class="grid" style="gap:12px">';
    if (!S.keys.length) html += '<div class="empty"><b>还没有 API Key</b>点击上方「创建 Key」生成一把</div>';
    S.keys.forEach(function (k) {
      var active = k.is_active; var expired = k.expires_at && new Date(k.expires_at) < new Date(); var pct = k.quota ? Math.min(100, (Number(k.used || 0) / Number(k.quota)) * 100) : 0;
      html += '<div class="key-item"><div class="ki-row"><div class="row gap wrap"><span class="key-prefix">' + esc(k.prefix) + '••••••••</span><b>' + esc(k.name || "default") + '</b><span class="badge ' + (active && !expired ? "ok" : "err") + '">' + (expired ? "已过期" : active ? "启用中" : "已停用") + '</span></div><div class="row gap"><button class="btn sm ghost" data-copy="' + esc(k.prefix) + '" data-kid="' + k.id + '">复制前缀</button><button class="btn sm ' + (active ? "danger" : "") + '" data-toggle="' + k.id + '" data-on="' + (active ? "1" : "0") + '">' + (active ? "停用" : "启用") + '</button><button class="btn sm danger" data-del="' + k.id + '">删除</button></div></div><div class="small muted">创建 ' + fmtTime(k.created_at) + (k.expires_at ? " · 到期 " + fmtTime(k.expires_at) : " · 永久有效") + " · 最近使用 " + (k.last_used ? fmtTime(k.last_used) : "—") + " · 已用 ¥" + money(k.used, 4) + (k.quota != null ? " / 上限 ¥" + money(k.quota) : " · 额度不限") + (k.allowed_models ? " · 限定：" + esc(k.allowed_models) : "") + "</div>" + (k.quota != null ? '<div class="progress"><i style="width:' + pct.toFixed(1) + '%"></i></div>' : "") + "</div>";
    });
    html += "</div>";
    el.innerHTML = html;
    $("#nkCreate").onclick = function () {
      var body = { name: $("#nkName").value.trim() || "additional" }; var d = $("#nkDays").value.trim(); var q = $("#nkQuota").value.trim(); var mm = $("#nkModels").value;
      if (d) body.expires_in_days = Number(d); if (q !== "") body.quota = Number(q); if (mm) body.allowed_models = mm;
      api("/auth/keys", { body: body }).then(function (r) { if (r.ok) { showNewKey(r.data.api_key); loadKeys(); toast("API Key 已创建", "ok"); } else toast(errText(r.data, "创建失败"), "err"); });
    };
    $$("[data-toggle]", el).forEach(function (b) { b.onclick = function () { api("/auth/keys/" + b.dataset.toggle, { method: "PATCH", body: { is_active: b.dataset.on !== "1" } }).then(function (r) { if (r.ok) loadKeys(); else toast(errText(r.data), "err"); }); }; });
    $$("[data-del]", el).forEach(function (b) { b.onclick = function () { if (!confirm("确定删除这把 API Key？删除后使用它的客户端会立即失效。")) return; api("/auth/keys/" + b.dataset.del, { method: "DELETE" }).then(function (r) { if (r.ok) { loadKeys(); toast("已删除"); } else toast(errText(r.data), "err"); }); }; });
    $$("[data-copy]", el).forEach(function (b) { b.onclick = function () { copy(b.dataset.copy, "Key 前缀已复制"); }; });
  }
  function showNewKey(key) { $("#newKeyValue").textContent = key; openModal("keyModal"); $("#copyNewKey").onclick = function () { copy(key, "API Key 已复制"); }; }

  /* ---------- 用量 ---------- */
  function renderUsage() {
    var el = $("#view-usage"); if (!el) return;
    if (!loggedIn()) { el.innerHTML = '<div class="empty" style="padding:70px 20px"><b>登录后查看用量</b>每一次调用的模型、Token、花费和耗时都会记录。<div style="margin-top:14px"><button class="btn primary" id="usageLogin">登录 / 注册</button></div></div>'; $("#usageLogin").onclick = function () { showAuth("login"); }; return; }
    var sm = S.summary || { total_requests: 0, total_tokens: 0, total_cost: 0, daily: [], by_model: [], by_upstream: [] };
    var maxCost = Math.max(0.000001, Math.max.apply(null, sm.daily.map(function (d) { return d.cost || 0; })));
    var bars = sm.daily.map(function (d, i) { var w = 100 / Math.max(sm.daily.length, 1); var h = Math.max(2, (d.cost || 0) / maxCost * 100); return '<rect x="' + (i * w + w * 0.22).toFixed(2) + '%" y="' + (100 - h).toFixed(1) + '%" width="' + (w * 0.56).toFixed(2) + '%" height="' + h.toFixed(1) + '%" rx="2" fill="url(#gchart)"><title>' + d.date + " · ¥" + money(d.cost, 4) + " · " + d.tokens + " tokens</title></rect>"; }).join("");
    var html = '<div class="grid g4">' + statCard("近 30 天请求", String(sm.total_requests), "所有 Key 合计") + statCard("消耗 Token", Number(sm.total_tokens).toLocaleString(), "输入 + 输出") + statCard("总花费", "¥" + money(sm.total_cost, 4), "按实际用量精确计费") + statCard("活跃 Key", String(S.keys.filter(function (k) { return k.is_active; }).length), "共 " + S.keys.length + " 把") + "</div>";
    html += '<div class="grid g2 mt"><div class="card"><div class="row between"><b>每日花费（近 30 天）</b><span class="small muted">单位：元</span></div><svg class="chart" viewBox="0 0 100 100" preserveAspectRatio="none"><defs><linearGradient id="gchart" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9b5cff"/><stop offset="1" stop-color="#6d5efc" stop-opacity=".45"/></linearGradient></defs>' + bars + '</svg><div class="legend"><span>峰值 ¥' + money(maxCost, 4) + '</span><span>最近 30 天</span></div></div><div class="card"><b>按模型统计</b>' + (sm.by_model.length ? '<div class="tbl-wrap mt"><table class="tbl"><thead><tr><th>模型</th><th>请求</th><th>Tokens</th><th>花费</th></tr></thead><tbody>' + sm.by_model.map(function (m) { return "<tr><td>" + esc(m.model) + "</td><td>" + m.requests + "</td><td>" + Number(m.tokens).toLocaleString() + "</td><td>¥" + money(m.cost, 4) + "</td></tr>"; }).join("") + "</tbody></table></div>" : '<div class="empty mt">暂无用量，去在线对话或调用 API 吧</div>') + "</div></div>";
    html += '<div class="section-head"><div><h2>调用明细</h2><p>最近 100 条记录，包含模型、线路、Token、耗时和状态</p></div><button class="btn sm ghost" id="exportCsv">导出 CSV</button></div>';
    html += '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>时间</th><th>模型</th><th>线路</th><th>输入</th><th>输出</th><th>耗时</th><th>花费（元）</th><th>状态</th></tr></thead><tbody>' + (S.usage.length ? S.usage.map(function (u) { return "<tr><td>" + fmtTime(u.created_at) + '</td><td class="mono">' + esc(u.model) + "</td><td>" + providerDot(u.upstream) + esc(PROVIDER[u.upstream] || u.upstream || "—") + "</td><td>" + u.prompt_tokens + "</td><td>" + u.completion_tokens + "</td><td>" + (u.latency_ms || 0) + " ms</td><td>¥" + money(u.cost, 5) + '</td><td><span class="badge ok">ok</span></td></tr>'; }).join("") : '<tr><td colspan="8" class="center muted">暂无调用记录</td></tr>') + "</tbody></table></div>";
    el.innerHTML = html;
    var csv = $("#exportCsv"); if (csv) csv.onclick = function () { var rows = [["time", "model", "upstream", "prompt_tokens", "completion_tokens", "total_tokens", "cost", "latency_ms", "endpoint"]]; S.usage.forEach(function (u) { rows.push([u.created_at, u.model, u.upstream, u.prompt_tokens, u.completion_tokens, u.total_tokens, u.cost, u.latency_ms, u.endpoint]); }); var blob = new Blob(["\ufeff" + rows.map(function (r) { return r.map(function (x) { return '"' + String(x == null ? "" : x).replace(/"/g, '""') + '"'; }).join(","); }).join("\n")], { type: "text/csv;charset=utf-8" }); var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "xiaok-usage.csv"; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000); };
  }

  /* ---------- 额度中心 ---------- */
  function renderWallet() {
    var el = $("#view-wallet"); if (!el) return;
    if (!loggedIn()) { el.innerHTML = '<div class="empty" style="padding:70px 20px"><b>登录后管理额度</b>签到领取额度、兑换码充值、查看每一笔流水。<div style="margin-top:14px"><button class="btn primary" id="walletLogin">登录 / 注册</button></div></div>'; $("#walletLogin").onclick = function () { showAuth("login"); }; return; }
    var b = S.binfo || {}; var signed = !!b.signed_in_today;
    var html = '<div class="grid g2"><div class="wallet-card"><span class="small muted">当前账户余额</span><div class="wallet-balance">¥' + money(S.balance) + '</div><p class="small muted" style="margin:4px 0 16px">输入 ¥' + money(b.price_in, 3) + " / 输出 ¥" + money(b.price_out, 3) + ' 每千 Token，余额不足时请求会被拒绝，不会欠费。</p><div class="row gap wrap"><button class="btn primary" id="signinBtn" ' + (signed ? "disabled" : "") + ">" + (signed ? "今日已签到" : "每日签到 +¥" + money(b.daily_checkin_amount)) + '</button><button class="btn ghost" data-go="usage">查看用量明细</button></div></div><div class="wallet-card"><b>兑换码</b><p class="small muted" style="margin:4px 0 12px">输入由管理员发放的兑换码，额度即时到账。</p><div class="redeem-row"><input class="input mono" id="redeemCode" placeholder="例如 XK-XXXXXX" autocomplete="off"><button class="btn primary" id="redeemBtn">兑换</button></div><p class="form-msg" id="redeemMsg"></p><div class="small muted" style="margin-top:8px">每日签到额度：¥' + money(b.daily_checkin_amount) + '；管理员可在后台调整。</div></div></div>';
    html += '<div class="section-head"><div><h2>额度流水</h2><p>入账、扣费与管理员调账记录</p></div></div><div class="card">' + (S.tx.length ? S.tx.map(function (t) { var plus = Number(t.amount) >= 0; return '<div class="tx-item"><div><b>' + (t.kind === "signin" ? "每日签到" : t.kind === "redeem" ? "兑换码" : t.kind === "usage" ? "调用扣费" : t.kind === "bonus" ? "注册赠送" : "管理员调账") + '</b><div class="small muted">' + fmtTime(t.created_at) + (t.note ? " · " + esc(t.note) : "") + '</div></div><div style="text-align:right"><div class="tx-amt ' + (plus ? "plus" : "minus") + '">' + (plus ? "+" : "") + money(t.amount, 4) + ' 元</div><div class="small muted">余额 ¥' + money(t.balance_after, 4) + "</div></div></div>"; }).join("") : '<div class="empty">暂无流水</div>') + "</div>";
    el.innerHTML = html;
    var sb = $("#signinBtn"); if (sb) sb.onclick = function () { api("/auth/signin", { body: {} }).then(function (r) { if (r.ok && r.data.success) { toast(r.data.message, "ok"); loadBalance(); loadWallet(); } else { toast((r.data && r.data.message) || errText(r.data, "签到失败"), "err"); } }); };
    $("#redeemBtn").onclick = function () { var code = $("#redeemCode").value.trim(); if (!code) { $("#redeemMsg").textContent = "请输入兑换码"; $("#redeemMsg").className = "form-msg err"; return; } api("/auth/redeem", { body: { code: code } }).then(function (r) { var m = $("#redeemMsg"); if (r.ok) { m.textContent = r.data.message || "兑换成功"; m.className = "form-msg ok"; $("#redeemCode").value = ""; toast("兑换成功", "ok"); loadBalance(); loadWallet(); } else { m.textContent = errText(r.data, "兑换失败"); m.className = "form-msg err"; } }); };
    $$("[data-go]", el).forEach(function (x) { x.onclick = function () { showView(x.dataset.go); }; });
  }

  /* ---------- 接入文档 ---------- */
  function renderDocs() {
    var el = $("#view-docs"); if (!el) return;
    var base = CFG.BASE || window.location.origin; var url = base + CFG.PREFIX;
    var key = S.key ? S.key : "sk_proxy_你的Key";
    var samples = {
      curl: "curl " + url + "/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer " + key + "\" \\\n  -d '{\n    \"model\": \"xkb-gpt-5\",\n    \"messages\": [{\"role\": \"user\", \"content\": \"你好，介绍一下自己\"}],\n    \"stream\": false\n  }'",
      python: "from openai import OpenAI\n\nclient = OpenAI(\n    base_url=\"" + url + "/v1\",\n    api_key=\"" + key + "\",\n)\n\nresp = client.chat.completions.create(\n    model=\"xkb-gpt-5\",\n    messages=[{\"role\": \"user\", \"content\": \"你好\"}],\n)\nprint(resp.choices[0].message.content)",
      js: "import OpenAI from \"openai\";\n\nconst client = new OpenAI({\n  baseURL: \"" + url + "/v1\",\n  apiKey: \"" + key + "\",\n});\n\nconst resp = await client.chat.completions.create({\n  model: \"xkb-gpt-5\",\n  messages: [{ role: \"user\", content: \"你好\" }],\n});\nconsole.log(resp.choices[0].message.content);",
      anthropic: "export ANTHROPIC_BASE_URL=\"" + url + "\"\nexport ANTHROPIC_AUTH_TOKEN=\"" + key + "\"\nexport ANTHROPIC_MODEL=\"xkb-gpt-5\"\n\n# 或使用 Anthropic SDK / Claude Code\n# endpoint: " + url + "/v1/messages",
      stream: "curl -N " + url + "/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer " + key + "\" \\\n  -d '{\"model\":\"xkb-gpt-5\",\"stream\":true,\"messages\":[{\"role\":\"user\",\"content\":\"写一首关于冬天的短诗\"}]}'"
    };
    var html = '<div class="card mb"><div class="row between wrap gap"><div><b>API 接入地址（Base URL）</b><div class="key-prefix mt" style="display:inline-block">' + esc(url + "/v1") + '</div></div><button class="btn sm" id="docCopyBase">复制地址</button></div><p class="small muted" style="margin:10px 0 0">认证请求头：<span class="mono">Authorization: Bearer sk_proxy_…</span> 或 <span class="mono">X-API-Key: sk_proxy_…</span>。模型列表：<span class="mono">GET ' + esc(url) + '/v1/models</span>，模型广场可在「模型广场」查看。</p></div>';
    html += '<div class="grid g2"><div class="card"><div class="tabs" id="docTabs"><button class="on" data-code="curl">curl</button><button data-code="python">Python</button><button data-code="js">Node.js</button><button data-code="anthropic">Anthropic / Claude Code</button><button data-code="stream">流式</button></div><pre class="code-block" id="docCode">' + esc(samples.curl) + '<button class="cp" id="docCopyCode">复制</button></pre></div><div class="card"><b>常用客户端预设</b><p class="small muted" style="margin:4px 0 10px">点击查看配置说明并一键复制关键字段</p><div class="preset-grid">' + [["cherry", "Cherry Studio", "OpenAI 兼容"], ["chatbox", "Chatbox", "OpenAI 兼容"], ["cursor", "Cursor", "OpenAI Base URL"], ["claude", "Claude Code", "Anthropic 环境变量"], ["dify", "Dify", "OpenAI API 兼容"], ["lobe", "LobeChat", "OpenAI 兼容"], ["nextchat", "NextChat", "自定义接口"], ["sdk", "OpenAI / Anthropic SDK", "代码接入"]].map(function (p) { return '<button class="preset-btn" data-preset="' + p[0] + '">' + p[1] + "<small>" + p[2] + "</small></button>"; }).join("") + '</div></div></div>';
    html += '<div class="grid g2 mt"><div class="card"><b>接口一览</b><div style="margin-top:8px">' + [["POST", "/v1/chat/completions", "OpenAI 对话补全（流式/非流式）"], ["POST", "/v1/messages", "Anthropic Messages 兼容"], ["POST", "/v1/messages/count_tokens", "Anthropic Token 估算"], ["GET", "/v1/models", "模型列表"], ["GET", "/v1/catalog", "模型广场目录（含标签/价格）"], ["GET", "/health", "服务与上游状态"], ["GET", "/auth/keys", "Key 管理（Bearer 登录态）"]].map(function (r) { return '<div class="endpoint"><span class="method ' + (r[0] === "POST" ? "post" : "") + '">' + r[0] + '</span><span class="mono">' + esc(CFG.PREFIX + r[1]) + '</span><span class="muted small">' + r[2] + "</span></div>"; }).join("") + '</div></div><div class="card"><b>响应头与错误码</b><p class="small muted" style="line-height:1.8;margin:8px 0 0">成功调用会返回 <span class="mono">X-Request-Id</span>（排查用）、<span class="mono">X-Upstream</span>（实际线路）、<span class="mono">X-Cost</span>（本次费用）、<span class="mono">X-Balance-Remaining</span>（剩余余额）；Anthropic 接口同样返回这些头。</p><div class="mt small" style="display:grid;gap:6px"><div><b>401</b> · API Key 无效或已过期</div><div><b>402</b> · 余额不足 / 当前 Key 额度用尽</div><div><b>403</b> · 账号停用，或该 Key 不允许调用此模型</div><div><b>429</b> · 每分钟请求过多 / 并发达到上限</div><div><b>502</b> · 上游不可用（已自动尝试其他线路）</div></div></div></div>';
    html += '<div class="card mt"><b>计费规则</b><p class="small muted" style="margin:8px 0 0;line-height:1.8">按实际 Token 计费：输入 ¥' + money(S.health && S.health.meta ? S.health.meta.price_in : 0.002, 3) + " / 千 Token，输出 ¥" + money(S.health && S.health.meta ? S.health.meta.price_out : 0.008, 3) + " / 千 Token，单次最低 ¥" + money(S.health && S.health.meta ? S.health.meta.min_charge : 0.001, 3) + "。流式请求在生成结束后结算；上游未返回 usage 时按内容长度估算。余额不足的请求不会发送到上游。</p></div>";
    el.innerHTML = html;
    var current = "curl";
    function setCode(k) { current = k; $("#docCode").innerHTML = esc(samples[k]) + '<button class="cp" id="docCopyCode">复制</button>'; $("#docCopyCode").onclick = function () { copy(samples[current], "示例已复制"); }; $$("#docTabs button").forEach(function (b) { b.classList.toggle("on", b.dataset.code === k); }); }
    $$("#docTabs button").forEach(function (b) { b.onclick = function () { setCode(b.dataset.code); }; });
    setCode("curl");
    $("#docCopyBase").onclick = function () { copy(url + "/v1", "Base URL 已复制"); };
    $$(".preset-btn", el).forEach(function (b) { b.onclick = function () { showPreset(b.dataset.preset, url, key); }; });
  }
  function showPreset(p, url, key) {
    var data = {
      cherry: ["Cherry Studio", "设置 → 模型服务 → 添加「OpenAI」→ API 地址填 <span class='mono'>" + esc(url + "/v1") + "</span>，API 密钥填你的 <span class='mono'>sk_proxy_…</span>；添加模型时填入「模型广场」里的模型 ID（如 <span class='mono'>xkb-gpt-5</span>）。"],
      chatbox: ["Chatbox", "设置 → 模型提供方 → 选择「OpenAI API 兼容」→ API 域名填 <span class='mono'>" + esc(url + "/v1") + "</span>，API Key 填 <span class='mono'>sk_proxy_…</span>，模型填模型 ID。"],
      cursor: ["Cursor", "设置 → Models → 添加 OpenAI API Key → Override OpenAI Base URL 填 <span class='mono'>" + esc(url + "/v1") + "</span>；添加并填入自定义模型 ID（仅启动时可用模型）。"],
      claude: ["Claude Code", "在终端设置环境变量后启动：<br><span class='mono'>ANTHROPIC_BASE_URL=" + esc(url) + "</span><br><span class='mono'>ANTHROPIC_AUTH_TOKEN=" + esc(key) + "</span><br><span class='mono'>ANTHROPIC_MODEL=xkb-gpt-5</span><br>本服务提供 <span class='mono'>/v1/messages</span> 与 <span class='mono'>/v1/messages/count_tokens</span>。"],
      dify: ["Dify", "设置 → 模型供应商 → OpenAI-API-compatible → API endpoint 填 <span class='mono'>" + esc(url + "/v1") + "</span>，API Key 填 <span class='mono'>sk_proxy_…</span>，模型类型选 LLM 并填写模型 ID。"],
      lobe: ["LobeChat", "设置 → 语言模型 → OpenAI → 填写 API 地址 <span class='mono'>" + esc(url + "/v1") + "</span> 与 API Key，自定义模型 ID 填模型广场中的 ID。"],
      nextchat: ["NextChat", "设置 → 自定义接口 → 接口地址填 <span class='mono'>" + esc(url + "/v1") + "</span>，API Key 填 <span class='mono'>sk_proxy_…</span>，模型填模型 ID。"],
      sdk: ["OpenAI / Anthropic SDK", "OpenAI SDK：<span class='mono'>base_url='" + esc(url + "/v1") + "', api_key='sk_proxy_…'</span><br>Anthropic SDK：<span class='mono'>base_url='" + esc(url) + "', api_key='sk_proxy_…'</span>（自动访问 /v1/messages）。"]
    }[p]; if (!data) return;
    $("#dialogCard").innerHTML = '<button class="icon-btn modal-x" data-close="dialogModal" aria-label="关闭">✕</button><h2 style="margin:0 0 8px">' + data[0] + '</h2><p class="muted" style="line-height:1.9">' + data[1] + '</p><div class="row gap wrap mt"><button class="btn primary" id="presetCopyBase">复制 Base URL</button><button class="btn" id="presetCopyKey">复制 API Key</button></div>';
    openModal("dialogModal");
    $("#presetCopyBase").onclick = function () { copy(p === "claude" ? url : url + "/v1", "地址已复制"); };
    $("#presetCopyKey").onclick = function () { if (!S.key) { toast("请先登录获取 API Key", "err"); return; } copy(S.key, "API Key 已复制"); };
  }

  /* ---------- 服务状态 ---------- */
  function renderStatus() {
    var el = $("#view-status"); if (!el) return;
    var h = S.health || {}; var meta = h.meta || {};
    el.innerHTML = '<div class="grid g3 mb">' + statCard("服务状态", h.ok ? "在线" : "降级", "版本 v" + esc(h.version || "1.0.0")) + statCard("可用上游", String((h.upstreams || []).filter(function (u) { return u.has_key && u.enabled; }).length), "共 " + (h.upstreams || []).length + " 条线路") + statCard("模型总数", String(S.catalog.length), "含品牌别名与原始模型") + '</div><div class="card mb"><div class="row between wrap gap"><div><b>上游线路探测</b><p class="small muted" style="margin:2px 0 0">实时请求各上游 <span class="mono">/models</span>，显示延迟与可达性</p></div><button class="btn sm primary" id="probeBtn">重新探测</button></div><div class="status-grid mt" id="upGrid"><div class="empty">点击「重新探测」获取实时状态</div></div></div><div class="card"><b>管理员入口</b><p class="small muted" style="margin:4px 0 8px">管理后台使用独立 <span class="mono">X-Admin-Key</span>（对应服务端 <span class="mono">ADMIN_KEY</span>），输入后进入。</p><div class="redeem-row" style="max-width:460px"><input class="input" id="adminKeyInput" type="password" placeholder="输入管理员密钥" autocomplete="off"><button class="btn" id="adminUnlockBtn">进入管理后台</button></div>' + (S.adminKey ? '<p class="small" style="color:var(--ok);margin:8px 0 0">已保存管理员密钥，可随时进入。</p>' : "") + "</div>";
    $("#probeBtn").onclick = function () { var g = $("#upGrid"); g.innerHTML = '<div class="empty"><span class="spinner"></span> 正在探测…</div>'; api("/upstreams").then(function (r) { if (!r.ok) { g.innerHTML = '<div class="empty">探测失败</div>'; return; } g.innerHTML = r.data.map(function (u) { var st = u.reachable === true ? '<span class="badge ok">可达</span>' : u.reachable === false ? '<span class="badge err">不可达</span>' : '<span class="badge warn">未配置</span>'; return '<div class="up-card"><div class="uc-head"><h4>' + providerDot(u.name) + esc(PROVIDER[u.name] || u.name) + "</h4>" + st + '</div><p class="small muted" style="margin:8px 0 0">' + (u.model_count || 0) + " 个模型" + (u.latency_ms != null ? " · 延迟 " + u.latency_ms + " ms" : "") + '</p><p class="small faint mono" style="margin:4px 0 0;word-break:break-all">' + esc(u.base_url || "") + "</p>" + (u.last_error ? '<p class="small" style="color:var(--err);margin:4px 0 0">' + esc(u.last_error) + "</p>" : "") + "</div>"; }).join(""); }); };
    $("#adminUnlockBtn").onclick = function () { var k = $("#adminKeyInput").value.trim(); if (!k) { toast("请输入管理员密钥", "err"); return; } S.adminKey = k; store.setRaw("xkb_admin_key", k); showView("admin"); };
  }

  /* ---------- 管理后台 ---------- */
  function renderAdmin() {
    var el = $("#view-admin"); if (!el) return;
    if (!S.adminKey) { el.innerHTML = '<div class="card center" style="padding:48px 20px"><h2 style="margin:0 0 8px">管理员验证</h2><p class="muted">请输入服务端配置的 ADMIN_KEY 后继续</p><div class="redeem-row" style="max-width:420px;margin:18px auto 0"><input class="input" id="adminKeyInput2" type="password" placeholder="X-Admin-Key"><button class="btn primary" id="adminUnlock2">进入</button></div><p class="form-msg err" id="adminMsg"></p></div>'; $("#adminUnlock2").onclick = function () { var k = $("#adminKeyInput2").value.trim(); if (!k) return; S.adminKey = k; store.setRaw("xkb_admin_key", k); adminApi("/stats").then(function (r) { if (r.ok) { S.adminStats = r.data; renderAdmin(); } else { S.adminKey = ""; store.setRaw("xkb_admin_key", ""); $("#adminMsg").textContent = errText(r.data, "管理员密钥无效"); } }); }; return; }
    var tabs = [["stats", "数据概览"], ["users", "用户管理"], ["codes", "兑换码"], ["settings", "系统设置"], ["usage", "调用日志"]];
    var html = '<div class="admin-tabs">' + tabs.map(function (t) { return '<button data-atab="' + t[0] + '" class="' + (S.adminTab === t[0] ? "on" : "") + '">' + t[1] + "</button>"; }).join("") + '<button id="adminExit" style="margin-left:auto">退出后台</button></div><div id="adminBody"><div class="empty"><span class="spinner"></span> 加载中…</div></div>';
    el.innerHTML = html;
    $$("[data-atab]", el).forEach(function (b) { b.onclick = function () { S.adminTab = b.dataset.atab; renderAdmin(); }; });
    $("#adminExit").onclick = function () { S.adminKey = ""; store.setRaw("xkb_admin_key", ""); S.adminTab = "stats"; renderAdmin(); };
    var body = $("#adminBody"), tab = S.adminTab;
    if (tab === "stats") adminApi("/stats").then(function (r) { if (!r.ok) return body.innerHTML = '<div class="empty">' + esc(errText(r.data)) + "</div>"; var d = r.data; body.innerHTML = '<div class="grid g4">' + statCard("注册用户", String(d.users), "累计账号") + statCard("启用 Key", String(d.active_keys), "当前可用") + statCard("今日调用", String(d.today.calls), "花费 ¥" + money(d.today.cost, 4)) + statCard("今日签到", String(d.today.signins), "每日签到人数") + '</div><div class="card mt"><b>今日热门模型</b>' + (d.top_models_today.length ? '<div class="tbl-wrap mt"><table class="tbl"><thead><tr><th>模型</th><th>调用次数</th></tr></thead><tbody>' + d.top_models_today.map(function (m) { return "<tr><td>" + esc(m.alias) + "</td><td>" + m.calls + "</td></tr>"; }).join("") + "</tbody></table></div>" : '<div class="empty mt">今天还没有调用</div>') + "</div>"; });
    if (tab === "users") adminApi("/users?limit=100").then(function (r) { if (!r.ok) return body.innerHTML = '<div class="empty">' + esc(errText(r.data)) + "</div>"; S.adminUsers = r.data.items || r.data; body.innerHTML = '<div class="filters"><input class="input" id="auQ" placeholder="搜索用户名或邮箱…"><button class="btn sm" id="auSearch">搜索</button></div>' + renderAdminUsers(S.adminUsers); bindAdminUsers(body); });
    if (tab === "codes") { adminApi("/redeem-codes").then(function (r) { S.adminCodes = r.ok && Array.isArray(r.data) ? r.data : []; body.innerHTML = '<div class="card mb"><b>生成兑换码</b><div class="grid g4 mt" style="grid-template-columns:1fr 1fr 1fr 1.4fr auto;align-items:end"><label class="small muted">面额（元）<input class="input" id="acAmount" type="number" min="0.01" step="0.1" value="5"></label><label class="small muted">可用次数<input class="input" id="acUses" type="number" min="1" value="1"></label><label class="small muted">有效天数<input class="input" id="acDays" type="number" min="1" placeholder="永久"></label><label class="small muted">备注<input class="input" id="acNote" placeholder="例如 活动奖励"></label><button class="btn primary" id="acCreate">生成</button></div></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>兑换码</th><th>面额</th><th>已用/上限</th><th>到期</th><th>备注</th><th>状态</th><th></th></tr></thead><tbody>' + (S.adminCodes.length ? S.adminCodes.map(function (c) { return '<tr><td class="mono"><b>' + esc(c.code) + '</b></td><td>¥' + money(c.amount) + "</td><td>" + c.used_count + " / " + c.max_uses + "</td><td>" + (c.expires_at ? fmtTime(c.expires_at) : "永久") + "</td><td>" + esc(c.note || "—") + '</td><td><span class="badge ' + (c.enabled && c.used_count < c.max_uses ? "ok" : "") + '">' + (c.enabled ? (c.used_count >= c.max_uses ? "已用完" : "有效") : "停用") + '</span></td><td><button class="btn xs danger" data-acdel="' + c.id + '">删除</button></td></tr>'; }).join("") : '<tr><td colspan="7" class="center muted">暂无兑换码</td></tr>') + "</tbody></table></div>"; bindAdminCodes(body); }); }
    if (tab === "settings") adminApi("/settings").then(function (r) { if (!r.ok) return body.innerHTML = '<div class="empty">' + esc(errText(r.data)) + "</div>"; var st = r.data.settings; S.adminSettings = st; body.innerHTML = '<div class="card"><b>计费与站点设置</b><div class="grid g2 mt">' + [["relay_name", "站名", "text"], ["tagline", "副标题", "text"], ["announcement", "首页公告", "text"], ["price_in", "输入价格（元/千 Token）", "number"], ["price_out", "输出价格（元/千 Token）", "number"], ["min_charge", "单次最低扣费（元）", "number"], ["daily_checkin_amount", "每日签到额度（元）", "number"], ["new_user_bonus", "新用户注册赠送（元）", "number"]].map(function (f) { return '<label class="small muted">' + f[1] + '<input class="input" id="as_' + f[0] + '" type="' + f[2] + '" step="0.0001" value="' + esc(st[f[0]]) + '"></label>'; }).join("") + '</div><label class="small muted" style="display:block;margin-top:12px">服务条款<textarea class="input" id="as_terms" rows="3">' + esc(st.terms || "") + '</textarea></label><div class="row gap mt"><button class="btn primary" id="asSave">保存设置</button><span class="small muted" id="asMsg"></span></div></div>'; $("#asSave").onclick = function () { var bodyData = {}; ["relay_name", "tagline", "announcement", "price_in", "price_out", "min_charge", "daily_checkin_amount", "new_user_bonus", "terms"].forEach(function (k) { var v = $("#as_" + k).value; bodyData[k] = ["price_in", "price_out", "min_charge", "daily_checkin_amount", "new_user_bonus"].indexOf(k) >= 0 ? Number(v) : v; }); adminApi("/settings", { method: "PUT", body: bodyData }).then(function (x) { if (x.ok) { S.adminSettings = x.data.settings; $("#asMsg").textContent = "已保存"; loadHealth(); toast("设置已保存", "ok"); } else { $("#asMsg").textContent = errText(x.data, "保存失败"); } }); }; });
    if (tab === "usage") adminApi("/usage?limit=200").then(function (r) { if (!r.ok) return body.innerHTML = '<div class="empty">' + esc(errText(r.data)) + "</div>"; S.adminUsage = Array.isArray(r.data) ? r.data : []; body.innerHTML = '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>时间</th><th>用户</th><th>模型</th><th>线路</th><th>Tokens</th><th>花费</th><th>状态</th></tr></thead><tbody>' + (S.adminUsage.length ? S.adminUsage.map(function (u) { return "<tr><td>" + fmtTime(u.created_at) + "</td><td>#" + u.user_id + '</td><td class="mono">' + esc(u.model) + "</td><td>" + esc(u.upstream || "—") + "</td><td>" + u.total_tokens + "</td><td>¥" + money(u.cost, 5) + "</td><td>" + esc(u.status || "ok") + "</td></tr>"; }).join("") : '<tr><td colspan="7" class="center muted">暂无记录</td></tr>') + "</tbody></table></div>"; });
  }
  function renderAdminUsers(items) { return '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>ID</th><th>用户名</th><th>邮箱</th><th>余额</th><th>状态</th><th>操作</th></tr></thead><tbody>' + items.map(function (u) { return "<tr><td>#" + u.id + "</td><td><b>" + esc(u.username) + "</b></td><td>" + esc(u.email) + '</td><td>¥' + money(u.balance, 4) + '</td><td><span class="badge ' + (u.is_active ? "ok" : "err") + '">' + (u.is_active ? "正常" : "停用") + '</span></td><td><div class="row gap"><button class="btn xs" data-ub="' + u.id + '">调账</button><button class="btn xs" data-us="' + u.id + '" data-on="' + (u.is_active ? "1" : "0") + '">' + (u.is_active ? "停用" : "启用") + "</button></div></td></tr>"; }).join("") + "</tbody></table></div>"; }
  function bindAdminUsers(body) {
    var reload = function () { adminApi("/users?limit=100").then(function (r) { if (r.ok) { S.adminUsers = r.data.items || r.data; body.innerHTML = '<div class="filters"><input class="input" id="auQ" placeholder="搜索用户名或邮箱…"><button class="btn sm" id="auSearch">搜索</button></div>' + renderAdminUsers(S.adminUsers); bindAdminUsers(body); } }); };
    $("#auSearch").onclick = function () { var q = $("#auQ").value.trim(); adminApi("/users?limit=100" + (q ? "&q=" + encodeURIComponent(q) : "")).then(function (r) { if (r.ok) { S.adminUsers = r.data.items || r.data; body.innerHTML = '<div class="filters"><input class="input" id="auQ" placeholder="搜索用户名或邮箱…" value="' + esc(q) + '"><button class="btn sm" id="auSearch">搜索</button></div>' + renderAdminUsers(S.adminUsers); bindAdminUsers(body); } }); };
    $$("[data-us]", body).forEach(function (b) { b.onclick = function () { adminApi("/users/" + b.dataset.us + "/status", { body: { is_active: b.dataset.on !== "1" } }).then(function (r) { if (r.ok) reload(); else toast(errText(r.data), "err"); }); }; });
    $$("[data-ub]", body).forEach(function (b) { b.onclick = function () { var v = prompt("调整余额（正数增加，负数扣减，单位元）：", "5"); if (v == null || v.trim() === "") return; var n = Number(v); if (isNaN(n)) { toast("请输入数字", "err"); return; } adminApi("/users/" + b.dataset.ub + "/balance", { body: { delta: n, note: "管理员后台调账" } }).then(function (r) { if (r.ok) { toast("余额已更新", "ok"); reload(); } else toast(errText(r.data, "调账失败"), "err"); }); }; });
  }
  function bindAdminCodes(body) {
    $("#acCreate").onclick = function () { var bodyData = { amount: Number($("#acAmount").value), max_uses: Number($("#acUses").value || 1), note: $("#acNote").value.trim() }; var d = $("#acDays").value.trim(); if (d) bodyData.expires_in_days = Number(d); adminApi("/redeem-codes", { body: bodyData }).then(function (r) { if (r.ok) { toast("兑换码已生成：" + r.data.code, "ok"); S.adminTab = "codes"; renderAdmin(); } else toast(errText(r.data, "生成失败"), "err"); }); };
    $$("[data-acdel]", body).forEach(function (b) { b.onclick = function () { if (!confirm("删除这个兑换码？")) return; adminApi("/redeem-codes/" + b.dataset.acdel, { method: "DELETE" }).then(function (r) { if (r.ok) { S.adminTab = "codes"; renderAdmin(); } else toast(errText(r.data), "err"); }); }; });
  }

  /* ---------- 侧栏/主题/事件 ---------- */
  function closeSide() { var sb = $("#sidebar"), sc = $("#scrim"); if (sb) sb.classList.remove("open"); if (sc) sc.classList.remove("show"); }
  function applyTheme() { var dark = document.documentElement.getAttribute("data-theme") !== "light"; var b = $("#themeBtn"); if (b) b.textContent = dark ? "☀" : "☾"; }
  function toggleTheme() { var next = document.documentElement.getAttribute("data-theme") !== "light" ? "light" : "dark"; document.documentElement.setAttribute("data-theme", next); try { localStorage.setItem("xkb_theme", next); } catch (e) {} applyTheme(); }
  function bindGlobal() {
    $$("#nav .nav-item").forEach(function (b) { b.onclick = function () { showView(b.dataset.view); }; });
    $("#hamburger").onclick = function () { $("#sidebar").classList.add("open"); $("#scrim").classList.add("show"); };
    $("#sideClose").onclick = closeSide; $("#scrim").onclick = closeSide; $("#themeBtn").onclick = toggleTheme;
    document.addEventListener("click", function (e) { var c = e.target.closest("[data-close]"); if (c) closeModal(c.dataset.close); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") $$(".modal").forEach(function (m) { if (!m.hidden) closeModal(m.id); }); });
    $$("#authTabs button").forEach(function (b) { b.onclick = function () { setAuthTab(b.dataset.tab); }; });
    $("#loginForm").onsubmit = function (e) { e.preventDefault(); var btn = $("#lgBtn"); btn.disabled = true; $("#authMsg").textContent = "登录中…"; $("#authMsg").className = "form-msg"; api("/auth/login", { body: { username: $("#lgUser").value.trim(), password: $("#lgPass").value } }).then(function (r) { btn.disabled = false; if (r.ok && r.data.api_key) { saveSession(r.data); closeModal("authModal"); toast("欢迎回来，" + (r.data.username || ""), "ok"); afterLogin(); } else { $("#authMsg").textContent = errText(r.data, "登录失败"); $("#authMsg").className = "form-msg err"; } }); };
    $("#registerForm").onsubmit = function (e) { e.preventDefault(); if (!$("#rgTerms").checked) { $("#authMsg").textContent = "请先阅读并同意服务条款"; $("#authMsg").className = "form-msg err"; return; } var btn = $("#rgBtn"); btn.disabled = true; $("#authMsg").textContent = "注册中…"; $("#authMsg").className = "form-msg"; api("/auth/register", { body: { username: $("#rgUser").value.trim(), email: $("#rgEmail").value.trim(), password: $("#rgPass").value, accept_terms: true } }).then(function (r) { btn.disabled = false; if (r.ok && r.data.api_key) { saveSession(r.data); closeModal("authModal"); toast("注册成功，已自动登录", "ok"); afterLogin(); } else { $("#authMsg").textContent = errText(r.data, "注册失败"); $("#authMsg").className = "form-msg err"; } }); };
  }

  function boot() {
    try { if (new URLSearchParams(location.search).get("embed") === "1") document.body.classList.add("embed-mode"); } catch (e) {}
    bindGlobal(); applyTheme(); applyAuthUI();
    if (S.adminKey) { /* 管理员入口默认展示 */ }
    loadHealth().then(function () { loadModels(); });
    if (loggedIn()) { loadBalance(); loadKeys(); loadUsage(); loadWallet(); }
    showView("overview");
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
