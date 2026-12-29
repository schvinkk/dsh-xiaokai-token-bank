/* AI 中转站门户脚本：无依赖，index.html 与 embed.html 共用。
   所有 DOM 查询都允许缺失（两个页面结构不同）。 */
(function () {
  "use strict";

  var CFG = window.SITE_CONFIG || { BASE: window.location.origin, PREFIX: "/ai" };
  var API = CFG.BASE + CFG.PREFIX;

  var ROOT = document.getElementById("llmproxyRoot");
  var $ = function (id) {
    if (ROOT) { var el = ROOT.querySelector('[id="' + id + '"]'); if (el) return el; }
    return document.getElementById(id);
  };
  var $all = function (sel) { return ROOT ? Array.prototype.slice.call(ROOT.querySelectorAll(sel)) : Array.prototype.slice.call(document.querySelectorAll(sel)); };
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };

  /* ---------- 状态 ---------- */
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    raw: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
  };

  var S = {
    key: store.raw("proxy_key") || "",
    user: store.raw("proxy_user") || "",
    view: "overview",
    models: [],
    balance: 0,
    health: null,
    abort: null,
    streaming: false,
    chat: store.get("proxy_chat", [])
  };

  /* ---------- 基础请求 ---------- */
  function headers(json) {
    var h = {};
    if (json) h["Content-Type"] = "application/json";
    if (S.key) h["Authorization"] = "Bearer " + S.key;
    return h;
  }

  function errText(d, fallback) {
    if (d && typeof d.detail === "string") return d.detail;
    if (d && Array.isArray(d.detail)) return d.detail.map(function (x) { return x.msg || JSON.stringify(x); }).join("；");
    if (d && d.detail) return JSON.stringify(d.detail);
    if (d && d.error && d.error.message) return d.error.message;
    return fallback || "请求失败";
  }

  function api(path, body, method) {
    return fetch(API + path, {
      method: method || (body === undefined ? "GET" : "POST"),
      headers: headers(body !== undefined),
      body: body !== undefined ? JSON.stringify(body) : undefined
    }).then(function (res) {
      return res.text().then(function (txt) {
        var data;
        try { data = JSON.parse(txt); } catch (e) { data = { raw: txt }; }
        return { ok: res.ok, status: res.status, data: data };
      });
    }).catch(function () {
      return { ok: false, status: 0, data: { detail: "网络错误，无法连接服务" } };
    });
  }

  /* ---------- Toast ---------- */
  function toast(text, kind) {
    var wrap = $("toastWrap");
    if (!wrap) return;
    var el = document.createElement("div");
    el.className = "toast" + (kind ? " " + kind : "");
    el.textContent = text;
    wrap.appendChild(el);
    setTimeout(function () {
      el.classList.add("out");
      setTimeout(function () { el.remove(); }, 260);
    }, 2400);
  }

  function setMsg(id, text, kind) {
    var el = $(id);
    if (!el) return;
    el.textContent = text || "";
    el.className = "msg" + (kind ? " " + kind : "");
  }

  function fmt(n, digits) { return Number(n || 0).toFixed(digits == null ? 2 : digits); }

  function fmtTime(s) {
    if (!s) return "-";
    var d = new Date(s.indexOf("T") >= 0 ? s : s.replace(" ", "T") + (s.indexOf("Z") >= 0 || s.indexOf("+") >= 0 ? "" : "Z"));
    if (isNaN(d.getTime())) return s;
    var p = function (x) { return (x < 10 ? "0" : "") + x; };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand("copy");
        ta.remove();
        ok ? resolve() : reject(new Error("copy failed"));
      } catch (e) { reject(e); }
    });
  }

  /* ---------- 主题（默认跟随系统，手动点过才写 data-theme） ---------- */
  function isDark() {
    var host = ROOT || document.documentElement;
    var attr = host.getAttribute("data-theme");
    if (attr === "dark") return true;
    if (attr === "light") return false;
    try { return !!(window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches); } catch (e) { return false; }
  }
  function applyTheme() {
    var btn = $("themeBtn");
    if (btn) btn.textContent = isDark() ? "☀️" : "🌙";
  }
  function toggleTheme() {
    var next = isDark() ? "light" : "dark";
    (ROOT || document.documentElement).setAttribute("data-theme", next);
    try { localStorage.setItem("xkb_theme", next); } catch (e) {}
    applyTheme();
  }

  /* ---------- 视图切换 ---------- */
  var VIEW_META = {
    overview: ["总览", "注册即用 · 按量计费 · 每日签到送额度"],
    chat: ["在线对话", "流式输出 · 上下文只存在你的浏览器"],
    keys: ["API Key", "明文只显示一次，创建后立刻复制保存"],
    usage: ["用量统计", "每一次调用的模型、Token、花费"],
    docs: ["接入文档", "OpenAI 兼容 · 任何客户端可接"]
  };

  function showView(name) {
    if (!VIEW_META[name]) name = "overview";
    if (name !== "overview" && name !== "docs" && !S.key) name = "overview";
    S.view = name;
    $all(".view").forEach(function (v) { v.classList.remove("active"); });
    var el = $("view-" + name);
    if (el) el.classList.add("active");
    $all("#nav button[data-view]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-view") === name);
    });
    var meta = VIEW_META[name];
    if ($("viewTitle")) $("viewTitle").textContent = meta[0];
    if ($("viewSub")) $("viewSub").textContent = meta[1];
    closeRail();
    if (name === "keys") loadKeys();
    if (name === "usage") loadUsage();
    if (name === "chat") renderChat();
    window.scrollTo({ top: 0 });
  }

  function openRail() {
    var rail = $("rail"), scrim = $("scrim");
    if (rail) rail.classList.add("open");
    if (scrim) scrim.classList.add("show");
  }
  function closeRail() {
    var rail = $("rail"), scrim = $("scrim");
    if (rail) rail.classList.remove("open");
    if (scrim) scrim.classList.remove("show");
  }

  /* ---------- 登录态 ---------- */
  function loggedIn() { return !!S.key; }

  function applyAuthUI() {
    var host = ROOT || document.body;
    host.classList.toggle("logged-in", loggedIn());
    host.classList.toggle("logged-out", !loggedIn());
    if ($("userName")) $("userName").textContent = S.user || "未登录";
    if ($("userAvatar")) $("userAvatar").textContent = (S.user || "?").slice(0, 1).toUpperCase();
    if ($("welcomeName")) $("welcomeName").textContent = S.user || "";
    updateBalanceUI();
  }

  function updateBalanceUI() {
    var t = fmt(S.balance);
    ["balanceInfo"].forEach(function (id) { if ($(id)) $(id).textContent = t; });
    if ($("userBalance")) $("userBalance").textContent = "余额 " + t + " 元";
    if ($("welcomeBalance")) $("welcomeBalance").textContent = t + " 元";
    if ($("chatHint")) {
      $("chatHint").textContent = loggedIn()
        ? "余额 " + t + " 元 · Enter 发送，Shift+Enter 换行"
        : "未登录，登录后即可对话";
    }
  }

  function saveSession(key, user) {
    S.key = key || "";
    S.user = user || "";
    if (S.key) { try { localStorage.setItem("proxy_key", S.key); } catch (e) {} }
    else { store.del("proxy_key"); }
    if (S.user) { try { localStorage.setItem("proxy_user", S.user); } catch (e) {} }
    else { store.del("proxy_user"); }
    /* 与主站账号态（xz_acct）共享登录：同源部署时一次登录全站通用 */
    try {
      if (S.key && S.user) localStorage.setItem("xz_acct", JSON.stringify({ key: S.key, username: S.user, userId: S.userId || null }));
      else localStorage.removeItem("xz_acct");
    } catch (e) {}
    applyAuthUI();
    try { if (typeof window.__xzAcctChanged === "function") window.__xzAcctChanged(); } catch (e) {}
  }

  function doLogin(e) {
    e.preventDefault();
    var btn = $("loginBtn");
    if (btn) btn.disabled = true;
    setMsg("lgMsg", "登录中…");
    api("/auth/login", { username: $("lgUser").value.trim(), password: $("lgPass").value })
      .then(function (r) {
        if (btn) btn.disabled = false;
        if (r.ok && r.data.api_key) {
          saveSession(r.data.api_key, r.data.username);
          setMsg("lgMsg", "登录成功", "ok");
          toast("欢迎回来，" + (r.data.username || ""), "ok");
          afterAuth();
        } else {
          setMsg("lgMsg", errText(r.data, "登录失败"), "err");
        }
      });
  }

  function doRegister(e) {
    e.preventDefault();
    if (!$("rgTerms").checked) { setMsg("rgMsg", "请先勾选同意服务条款", "err"); return; }
    var btn = $("registerBtn");
    if (btn) btn.disabled = true;
    setMsg("rgMsg", "注册中…");
    api("/auth/register", {
      username: $("rgUser").value.trim(),
      email: $("rgEmail").value.trim(),
      password: $("rgPass").value,
      accept_terms: true
    }).then(function (r) {
      if (btn) btn.disabled = false;
      if (r.ok && r.data.api_key) {
        saveSession(r.data.api_key, r.data.username);
        S.balance = Number(r.data.balance || 0);
        setMsg("rgMsg", "注册成功，余额 " + fmt(S.balance) + " 元", "ok");
        toast("注册成功，已自动登录", "ok");
        afterAuth();
      } else {
        setMsg("rgMsg", errText(r.data, "注册失败"), "err");
      }
    });
  }

  function afterAuth() {
    applyAuthUI();
    loadBalance();
    loadKeys();
    loadModels(true);
    showView(S.view === "overview" ? "overview" : S.view);
    renderDocs();
    /* 补 userId 回写 xz_acct：主站发布绑定账号需要它 */
    api("/auth/me").then(function (r) {
      var d = r.data || {};
      var uid = d.id || d.user_id;
      if (r.ok && uid) {
        S.userId = uid;
        try { localStorage.setItem("xz_acct", JSON.stringify({ key: S.key, username: S.user, userId: uid })); } catch (e) {}
      }
    });
  }

  function logout() {
    saveSession("", "");
    S.balance = 0;
    S.chat = [];
    store.del("proxy_chat");
    toast("已退出登录");
    showView("overview");
    renderChat();
  }

  /* ---------- 数据加载 ---------- */
  function loadHealth() {
    api("/health").then(function (r) {
      var dot = $("statusDot"), txt = $("statusText"), hdot = $("heroDot"), hst = $("heroStatus");
      if (!r.ok) {
        if (dot) dot.className = "dot err";
        if (txt) txt.textContent = "后端未连接";
        if (hdot) hdot.className = "dot err";
        if (hst) hst.textContent = "服务离线";
        return;
      }
      S.health = r.data;
      var ups = (r.data.upstreams || []).filter(function (u) {
        /* 新版 health 返回 configured / reachable；旧版返回 enabled / has_key */
        if ("configured" in u || "reachable" in u) return u.configured && u.reachable;
        return u.enabled && u.has_key;
      });
      var ok = ups.length > 0;
      /* 失效上游及原因（密钥失效 / 网络不可达），避免只看到"无可用上游"却不知道问题在哪 */
      var bad = (r.data.upstreams || []).filter(function (u) {
        return u.configured && !u.reachable;
      }).map(function (u) {
        var why = u.error === "invalid_key" ? "密钥失效"
          : u.error === "network_error" ? "网络不可达"
          : (u.error ? String(u.error) : ("HTTP " + (u.status || "?")));
        return u.name + "(" + why + ")";
      });
      if (dot) dot.className = "dot" + (ok ? " ok" : " err");
      if (txt) txt.textContent = ok
        ? "上游 " + ups.map(function (u) { return u.name; }).join(" / ") + (bad.length ? "（" + bad.join("、") + "异常）" : "")
        : (bad.length ? "无可用上游：" + bad.join("、") : "无可用上游");
      if (hdot) hdot.className = "dot" + (ok ? " ok" : " err");
      if (hst) hst.textContent = ok ? "服务在线" : "上游维护中";
      if (r.data.daily_checkin_amount != null && $("statSignin")) $("statSignin").textContent = fmt(r.data.daily_checkin_amount, 2);
      if (r.data.terms && $("termsText")) $("termsText").textContent = "我已阅读并同意：" + r.data.terms;
      if (r.data.terms && $("docsTerms")) $("docsTerms").textContent = r.data.terms;
      renderPricing();
    });
  }

  function renderPricing() {
    var el = $("docsPricing");
    var pin = S.balanceInfo && S.balanceInfo.price_in;
    if (el) {
      el.innerHTML =
        "输入：<b>" + fmt(pin != null ? pin : 0.002, 3) + " 元 / 1K Token</b><br>" +
        "输出：<b>" + fmt(S.balanceInfo && S.balanceInfo.price_out != null ? S.balanceInfo.price_out : 0.008, 3) + " 元 / 1K Token</b><br>" +
        "签到：<b>" + fmt(S.health && S.health.daily_checkin_amount != null ? S.health.daily_checkin_amount : 1, 2) + " 元 / 天</b><br>" +
        "余额不足时请求会被拒绝并返回明确错误，不会欠费。";
      if ($("statPrice")) $("statPrice").textContent = fmt(pin != null ? pin : 0.002, 3) + " / " + fmt(S.balanceInfo && S.balanceInfo.price_out != null ? S.balanceInfo.price_out : 0.008, 3);
    }
  }

  function loadBalance() {
    if (!loggedIn()) return;
    api("/auth/balance").then(function (r) {
      if (r.ok) {
        S.balance = Number(r.data.balance || 0);
        S.balanceInfo = r.data;
        updateBalanceUI();
        renderPricing();
        renderUsageStats();
      } else if (r.status === 401) {
        saveSession("", "");
        toast("登录已失效，请重新登录", "err");
      }
    });
  }

  function loadModels(fillSelect) {
    api("/v1/models").then(function (r) {
      if (!r.ok || !Array.isArray(r.data.data)) return;
      S.models = r.data.data;
      if ($("statModels")) $("statModels").textContent = S.models.length;
      var sel = $("chatModel");
      if (sel && (fillSelect || !sel.options.length)) {
        var prev = sel.value;
        sel.innerHTML = "";
        S.models.forEach(function (m) {
          var o = document.createElement("option");
          o.value = m.id;
          o.textContent = m.id;
          sel.appendChild(o);
        });
        if (prev && S.models.some(function (m) { return m.id === prev; })) sel.value = prev;
        var saved = store.raw("proxy_model");
        if (saved && S.models.some(function (m) { return m.id === saved; })) sel.value = saved;
      }
      var tb = $("docsModels");
      if (tb) {
        tb.innerHTML = S.models.length
          ? S.models.slice(0, 60).map(function (m) {
              return "<tr><td class='mono'>" + esc(m.id) + "</td><td>" + esc(m.upstream || m.owned_by || "-") + "</td></tr>";
            }).join("")
          : "<tr><td colspan='2'>暂无可用模型</td></tr>";
      }
    });
  }

  function loadKeys() {
    if (!loggedIn() || !$("keyRows")) return;
    api("/auth/keys").then(function (r) {
      var tb = $("keyRows"), empty = $("keyEmpty");
      if (!tb) return;
      if (!r.ok || !Array.isArray(r.data)) {
        tb.innerHTML = "";
        if (empty) { empty.hidden = false; empty.querySelector("b").textContent = "加载失败"; }
        return;
      }
      var keys = r.data;
      tb.innerHTML = keys.map(function (k) {
        return "<tr>" +
          "<td class='mono'>" + esc(k.prefix) + "…</td>" +
          "<td>" + esc(k.name || "-") + "</td>" +
          "<td><span class='tag " + (k.is_active ? "on'>启用" : "off'>禁用") + "</span></td>" +
          "<td>" + esc(fmtTime(k.created_at)) + "</td>" +
          "<td>" + (k.expires_at ? esc(fmtTime(k.expires_at)) : "永久") + "</td>" +
          "<td><button type='button' class='btn sm danger' data-del-key='" + k.id + "'>删除</button></td>" +
          "</tr>";
      }).join("");
      if (empty) empty.hidden = keys.length > 0;
      if ($("curKey")) $("curKey").textContent = S.key ? maskKey(S.key) : "尚未登录";
      if ($("welcomeKeys")) $("welcomeKeys").textContent = keys.length ? keys.length + " 把 Key，前缀 " + keys.map(function (k) { return k.prefix; }).join("、") : "还没有 Key，去创建一把";
      renderDocs();
    });
  }

  function maskKey(k) {
    if (!k) return "";
    return k.length <= 16 ? k : k.slice(0, 12) + "…" + k.slice(-4);
  }

  function newKey() {
    var name = ($("newKeyName") || {}).value || "";
    var days = parseInt(($("newKeyDays") || {}).value || "", 10);
    var body = {};
    if (name.trim()) body.name = name.trim();
    if (days > 0) body.expires_in_days = days;
    api("/auth/keys", body).then(function (r) {
      if (r.ok && r.data.api_key) {
        S.key = r.data.api_key;
        try { localStorage.setItem("proxy_key", S.key); } catch (e) {}
        var box = $("newKeyBox");
        if (box) {
          box.innerHTML = "<div class='keybox'><span class='kk'>" + esc(r.data.api_key) + "</span>" +
            "<button type='button' class='btn sm' data-copy='" + esc(r.data.api_key) + "'>复制</button></div>" +
            "<div class='msg ok'>新 Key 已创建并设为当前使用，明文只显示这一次</div>";
        }
        if ($("curKey")) $("curKey").textContent = maskKey(S.key);
        loadKeys();
        toast("新 Key 已创建", "ok");
      } else {
        toast(errText(r.data, "创建失败"), "err");
      }
    });
  }

  function delKey(id) {
    if (!confirm("删除这把 Key？使用它的客户端会立刻失效。")) return;
    api("/auth/keys/" + id, undefined, "DELETE").then(function (r) {
      if (r.ok) { toast("已删除", "ok"); loadKeys(); }
      else toast(errText(r.data, "删除失败"), "err");
    });
  }

  /* ---------- 用量 ---------- */
  var usageData = [];
  function loadUsage() {
    if (!loggedIn() || !$("usageRows")) return;
    api("/auth/usage?limit=50").then(function (r) {
      var tb = $("usageRows"), empty = $("usageEmpty");
      if (!r.ok || !Array.isArray(r.data)) return;
      usageData = r.data;
      tb.innerHTML = usageData.map(function (u) {
        return "<tr>" +
          "<td>" + esc(fmtTime(u.created_at)) + "</td>" +
          "<td class='mono'>" + esc(u.alias || u.model) + "</td>" +
          "<td>" + esc(u.upstream || "-") + "</td>" +
          "<td>" + (u.prompt_tokens != null ? u.prompt_tokens : "-") + "</td>" +
          "<td>" + (u.completion_tokens != null ? u.completion_tokens : "-") + "</td>" +
          "<td class='mono'>" + fmt(u.cost, 6) + "</td>" +
          "</tr>";
      }).join("");
      if (empty) empty.hidden = usageData.length > 0;
      renderUsageStats();
    });
  }

  function renderUsageStats() {
    var box = $("usageStats");
    if (!box) return;
    var calls = usageData.length;
    var tokens = usageData.reduce(function (a, u) { return a + Number(u.total_tokens || 0); }, 0);
    var cost = usageData.reduce(function (a, u) { return a + Number(u.cost || 0); }, 0);
    box.innerHTML =
      "<div class='stat'><b>" + calls + "</b><small>最近调用</small></div>" +
      "<div class='stat'><b>" + tokens.toLocaleString() + "</b><small>消耗 Token</small></div>" +
      "<div class='stat'><b>" + fmt(cost, 4) + "</b><small>最近花费（元）</small></div>" +
      "<div class='stat good'><b style='color:var(--ok)'>" + fmt(S.balance) + "</b><small>当前余额（元）</small></div>";
  }

  /* ---------- 签到 ---------- */
  function doSignin() {
    if (!loggedIn()) { toast("请先登录", "err"); return; }
    var btn = $("signinBtn");
    if (btn) btn.disabled = true;
    setMsg("signinMsg", "签到中…");
    api("/auth/signin", {}).then(function (r) {
      if (btn) btn.disabled = false;
      if (r.ok && r.data.success) {
        S.balance = Number(r.data.balance);
        updateBalanceUI();
        setMsg("signinMsg", r.data.message + "，余额 " + fmt(S.balance) + " 元", "ok");
        toast(r.data.message || "签到成功", "ok");
      } else {
        setMsg("signinMsg", (r.data && r.data.message) || errText(r.data, "签到失败"), "err");
      }
    });
  }

  /* ---------- 邀请码兑换 ---------- */
  function doRedeem() {
    if (!loggedIn()) { toast("请先登录", "err"); return; }
    var input = $("inviteCode");
    var btn = $("redeemBtn");
    var code = input ? String(input.value || "").trim() : "";
    if (!code) { setMsg("inviteMsg", "请输入邀请码", "err"); return; }
    if (btn) btn.disabled = true;
    setMsg("inviteMsg", "兑换中…");
    api("/auth/redeem", { code: code }).then(function (r) {
      if (btn) btn.disabled = false;
      if (r.ok && r.data && r.data.success) {
        S.balance = Number(r.data.balance);
        updateBalanceUI();
        setMsg("inviteMsg", (r.data.message || "兑换成功") + "，余额 " + fmt(S.balance) + " 元", "ok");
        toast(r.data.message || "兑换成功", "ok");
        if (input) input.value = "";
      } else {
        setMsg("inviteMsg", (r.data && r.data.message) || errText(r.data, "兑换失败"), "err");
      }
    });
  }

  /* ---------- 文档区 ---------- */
  function renderDocs() {
    var base = $("docsBase");
    if (base) base.textContent = API + "/v1";
    var model = (S.models[0] || {}).id || "xkb-gpt-5";
    var curl = $("docsCurl");
    if (curl) {
      curl.textContent =
        "curl " + API + "/v1/chat/completions \\\n" +
        "  -H \"Authorization: Bearer " + (S.key ? maskKey(S.key) : "sk_proxy_你的Key") + "\" \\\n" +
        "  -H \"Content-Type: application/json\" \\\n" +
        "  -d '{\"model\":\"" + model + "\",\"messages\":[{\"role\":\"user\",\"content\":\"你好\"}]}'";
    }
    var py = $("docsPython");
    if (py) {
      py.textContent =
        "from openai import OpenAI\n\n" +
        "client = OpenAI(\n" +
        "    base_url=\"" + API + "/v1\",\n" +
        "    api_key=\"" + (S.key ? maskKey(S.key) : "sk_proxy_你的Key") + "\",\n" +
        ")\n\n" +
        "resp = client.chat.completions.create(\n" +
        "    model=\"" + model + "\",\n" +
        "    messages=[{\"role\": \"user\", \"content\": \"你好\"}],\n" +
        ")\n" +
        "print(resp.choices[0].message.content)";
    }
    var snip = $("clientSnippet");
    if (snip) {
      snip.textContent =
        "Base URL: " + API + "/v1\n" +
        "API Key:  " + (S.key ? maskKey(S.key) : "sk_proxy_你的Key") + "\n" +
        "Model:    " + model + "\n\n" +
        "# Claude Code / Anthropic SDK\n" +
        "ANTHROPIC_BASE_URL=" + API + "/v1\n" +
        "ANTHROPIC_AUTH_TOKEN=" + (S.key ? maskKey(S.key) : "sk_proxy_你的Key");
    }
  }

  /* ---------- 对话 ---------- */
  function renderChat() {
    var body = $("chatBody");
    if (!body) return;
    if (!S.chat.length) {
      body.innerHTML =
        "<div class='empty' style='border:0;background:transparent'>" +
        "<b>开始对话</b>选择模型，输入消息，Enter 发送。<br>对话记录只保存在你的浏览器里。</div>";
      return;
    }
    body.innerHTML = S.chat.map(function (m, i) { return chatMsgHtml(m, i); }).join("");
    body.scrollTop = body.scrollHeight;
  }

  function chatMsgHtml(m, i) {
    if (m.role === "user") {
      return "<div class='chat-msg user'><div class='bubble'>" + esc(m.content) + "</div></div>";
    }
    var cls = "chat-msg" + (m.error ? " error" : "");
    var meta = m.meta ? "<div class='chat-meta'>" + esc(m.meta) + "</div>" : "";
    var content = m.streaming && !m.content
      ? "<span class='typing'><i></i><i></i><i></i></span>"
      : esc(m.content) + (m.streaming ? "<span class='cursor'></span>" : "");
    return "<div class='" + cls + "' data-mid='" + i + "'>" +
      "<div class='avatar' aria-hidden='true'>✦</div>" +
      "<div style='min-width:0;flex:1'><div class='bubble' style='max-width:100%'>" + content + "</div>" + meta + "</div></div>";
  }

  function persistChat() {
    var keep = S.chat.filter(function (m) { return !m.streaming; }).slice(-60).map(function (m) {
      return { role: m.role, content: m.content };
    });
    store.set("proxy_chat", keep);
  }

  function updateMsgEl(i) {
    var body = $("chatBody");
    if (!body) return;
    var old = body.querySelector("[data-mid='" + i + "']");
    var html = chatMsgHtml(S.chat[i], i);
    if (old) {
      var tmp = document.createElement("div");
      tmp.innerHTML = html;
      old.replaceWith(tmp.firstElementChild);
    } else {
      body.insertAdjacentHTML("beforeend", html);
    }
    body.scrollTop = body.scrollHeight;
  }

  function sendChat() {
    if (S.streaming) { stopChat(); return; }
    if (!loggedIn()) { toast("请先登录", "err"); showView("overview"); return; }
    var input = $("chatInput");
    var text = (input.value || "").trim();
    if (!text) return;
    var model = ($("chatModel") || {}).value || (S.models[0] || {}).id;
    if (!model) { toast("暂无可用模型", "err"); return; }
    var effort = ($("chatEffort") || {}).value || "";

    S.chat.push({ role: "user", content: text });
    var asst = { role: "assistant", content: "", streaming: true, meta: "" };
    S.chat.push(asst);
    var idx = S.chat.length - 1;
    input.value = "";
    autoGrow(input);
    renderChat();
    setSendState(true);

    var msgs = S.chat.filter(function (m) { return !m.error && m.content; })
      .slice(0, -1)
      .map(function (m) { return { role: m.role, content: m.content }; });

    var payload = { model: model, messages: msgs, stream: true, stream_options: { include_usage: true } };
    if (effort) payload.reasoning_effort = effort;

    S.abort = new AbortController();
    var started = Date.now();

    fetch(API + "/v1/chat/completions", {
      method: "POST",
      headers: headers(true),
      body: JSON.stringify(payload),
      signal: S.abort.signal
    }).then(function (res) {
      var ct = res.headers.get("content-type") || "";
      if (!res.ok) {
        return res.text().then(function (txt) {
          var d; try { d = JSON.parse(txt); } catch (e) { d = { detail: txt.slice(0, 300) }; }
          throw { status: res.status, detail: errText(d, "HTTP " + res.status) };
        });
      }
      if (ct.indexOf("text/event-stream") >= 0) {
        return readSSE(res, asst, idx, started);
      }
      return res.json().then(function (d) {
        var ch = (d.choices || [])[0] || {};
        asst.content = (ch.message && ch.message.content) || "";
        asst.meta = usageMeta(d.usage, Date.now() - started);
      });
    }).then(function () {
      asst.streaming = false;
      updateMsgEl(idx);
      setSendState(false);
      persistChat();
      loadBalance();
    }).catch(function (err) {
      asst.streaming = false;
      if (err && err.name === "AbortError") {
        asst.meta = (asst.meta ? asst.meta + " · " : "") + "已停止";
        updateMsgEl(idx);
        setSendState(false);
        persistChat();
        return;
      }
      asst.error = true;
      asst.content = "请求失败：" + ((err && err.detail) || (err && err.message) || "未知错误") +
        (err && err.status === 402 ? "（余额不足，先签到或充值）" : "");
      updateMsgEl(idx);
      setSendState(false);
      persistChat();
      if (err && err.status === 401) { saveSession("", ""); toast("登录已失效", "err"); }
    });
  }

  function usageMeta(u, ms) {
    var parts = [];
    if (u && u.total_tokens != null) parts.push(u.total_tokens + " tokens");
    if (u && u.prompt_tokens != null) parts.push("入 " + u.prompt_tokens + " / 出 " + (u.completion_tokens != null ? u.completion_tokens : "-"));
    parts.push((ms / 1000).toFixed(1) + "s");
    return parts.join(" · ");
  }

  function readSSE(res, asst, idx, started) {
    var reader = res.body.getReader();
    var dec = new TextDecoder("utf-8");
    var buf = "";
    function pump() {
      return reader.read().then(function (r) {
        if (r.done) return;
        buf += dec.decode(r.value, { stream: true });
        var lines = buf.split("\n");
        buf = lines.pop();
        for (var i = 0; i < lines.length; i++) {
          var line = lines[i].trim();
          if (!line || line.indexOf("data:") !== 0) continue;
          var data = line.slice(5).trim();
          if (data === "[DONE]") continue;
          var obj;
          try { obj = JSON.parse(data); } catch (e) { continue; }
          if (obj.error) {
            throw { status: 502, detail: obj.error.message || "上游错误" };
          }
          var ch = (obj.choices || [])[0];
          if (ch && ch.delta) {
            if (ch.delta.content) asst.content += ch.delta.content;
          }
          if (obj.usage) asst.meta = usageMeta(obj.usage, Date.now() - started);
        }
        updateMsgEl(idx);
        return pump();
      });
    }
    return pump();
  }

  function stopChat() {
    if (S.abort) { try { S.abort.abort(); } catch (e) {} }
  }

  function setSendState(on) {
    S.streaming = on;
    var btn = $("chatSend");
    if (!btn) return;
    btn.textContent = on ? "停止" : "发送";
    btn.classList.toggle("danger", on);
  }

  function autoGrow(ta) {
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 190) + "px";
  }

  /* ---------- 事件绑定 ---------- */
  function bind(id, ev, fn) {
    var el = $(id);
    if (el) el.addEventListener(ev, fn);
  }

  function bindAll() {
    applyTheme();
    bind("themeBtn", "click", toggleTheme);
    bind("hamburger", "click", openRail);
    bind("scrim", "click", closeRail);
    bind("loginForm", "submit", doLogin);
    bind("registerForm", "submit", doRegister);
    bind("logoutBtn", "click", logout);
    bind("signinBtn", "click", doSignin);
    bind("redeemBtn", "click", doRedeem);
    bind("newKeyBtn", "click", newKey);
    bind("chatSend", "click", sendChat);
    bind("chatClear", "click", function () {
      S.chat = [];
      store.del("proxy_chat");
      renderChat();
      toast("对话已清空");
    });
    bind("copyKey", "click", function () {
      if (!S.key) { toast("尚未登录", "err"); return; }
      copyText(S.key).then(function () { toast("已复制完整 Key", "ok"); }, function () { toast("复制失败，请手动复制", "err"); });
    });
    bind("copyBase", "click", function () {
      copyText(API + "/v1").then(function () { toast("已复制接口地址", "ok"); });
    });
    bind("heroRegister", "click", function () {
      if (loggedIn()) { showView("chat"); return; }
      switchAuth("register");
      showView("overview");
      var c = $("authCard");
      if (c) c.scrollIntoView({ behavior: "smooth", block: "center" });
      if ($("rgUser")) $("rgUser").focus();
    });
    bind("heroLogin", "click", function () {
      switchAuth("login");
      showView("overview");
      if ($("lgUser")) $("lgUser").focus();
    });
    bind("heroChat", "click", function () { showView("chat"); });
    bind("authTabLogin", "click", function () { switchAuth("login"); });
    bind("authTabRegister", "click", function () { switchAuth("register"); });

    (ROOT || document).addEventListener("click", function (e) {
      if (ROOT && !ROOT.contains(e.target)) return;
      var navBtn = e.target.closest("#nav button[data-view]");
      if (navBtn) { showView(navBtn.getAttribute("data-view")); return; }
      var goto = e.target.closest("[data-goto]");
      if (goto) { showView(goto.getAttribute("data-goto")); return; }
      var del = e.target.closest("[data-del-key]");
      if (del) { delKey(del.getAttribute("data-del-key")); return; }
      var cp = e.target.closest("[data-copy]");
      if (cp) { copyText(cp.getAttribute("data-copy")).then(function () { toast("已复制", "ok"); }); return; }
    });

    var input = $("chatInput");
    if (input) {
      input.addEventListener("keydown", function (e) {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendChat(); }
      });
      input.addEventListener("input", function () { autoGrow(input); });
    }
    var sel = $("chatModel");
    if (sel) sel.addEventListener("change", function () { try { localStorage.setItem("proxy_model", sel.value); } catch (e) {} });
  }

  function switchAuth(mode) {
    var isReg = mode === "register";
    if ($("loginForm")) $("loginForm").hidden = isReg;
    if ($("registerForm")) $("registerForm").hidden = !isReg;
    if ($("authTabLogin")) $("authTabLogin").classList.toggle("on", !isReg);
    if ($("authTabRegister")) $("authTabRegister").classList.toggle("on", isReg);
    if ($("authTitle")) $("authTitle").textContent = isReg ? "注册" : "登录";
    if ($("authSub")) $("authSub").textContent = isReg ? "注册成功自动登录，立刻可用" : "登录后创建 API Key，即可接入客户端";
  }


  /* ---------- 启动 ---------- */
  bindAll();
  applyAuthUI();
  loadHealth();
  loadModels(true);
  renderChat();
  renderDocs();
  renderUsageStats();
  if (loggedIn()) {
    loadBalance();
    loadKeys();
  }


  /* ===== 与主站账号态同步：主站登录/退出后调用 window.__llmproxySync() ===== */
  window.__llmproxySync = function () {
    var k = store.raw("proxy_key") || "";
    var u = store.raw("proxy_user") || "";
    if (k !== S.key || u !== S.user) {
      S.key = k; S.user = u;
      applyAuthUI();
      if (k) { loadBalance(); loadKeys(); loadModels(true); } else { S.balance = 0; updateBalanceUI(); }
    }
  };
  window.addEventListener("storage", function (ev) {
    if (ev.key === "xz_acct" || ev.key === "proxy_key" || ev.key === "proxy_user") window.__llmproxySync();
  });
  try { window.__llmproxySync(); } catch (e) {}

})();
