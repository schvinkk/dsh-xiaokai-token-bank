import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

// Public relay entry: DSH Model Gateway + Supabase metering.
// 部署前必须配置环境变量（Supabase Dashboard → Edge Functions → Secrets）：
//   DSH_UPSTREAM_KEY   上游网关 API Key（必填，不再硬编码在源码里）
//   DSH_UPSTREAM_URL   上游网关地址（可选，默认见下）
//   PRICE_PER_REQUEST  单次扣费金额（可选，默认 0.001）
//   CHECKIN_AMOUNT     每日签到赠送额度（可选，默认 1.0）
// 数据库需先执行 app/supabase_migration.sql（含 llm_deduct_balance / llm_add_balance RPC）。
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-api-key, content-type, anthropic-version",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

const UPSTREAM = Deno.env.get("DSH_UPSTREAM_URL") || "https://gateway.xiaokai-useful-box.us.ci";
const UPSTREAM_KEY = Deno.env.get("DSH_UPSTREAM_KEY") || "";
const PRICE_PER_REQUEST = Number(Deno.env.get("PRICE_PER_REQUEST") || 0.001);
const CHECKIN_AMOUNT = Number(Deno.env.get("CHECKIN_AMOUNT") || 1.0);
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const TERMS =
  "本服务仅供学习参考与个人测试使用，禁止用于任何盈利性、商业性或批量转售用途。" +
  "禁止将本服务包装成付费产品、对外转售 Key、或以任何形式从中获利。" +
  "站长保留随时停用违规账号与 Key 的权利。";

const BRAND = "xkb";

// 品牌别名 -> DSH provider-qualified 模型 ID
const ALIASES: Record<string, string> = {
  "xkb-deepseek-chat": "deepseek-account/deepseek-v4-pro",
  "xkb-deepseek-flash": "deepseek-account/deepseek-flash",
  "xkb-deepseek-reasoner": "deepseek-account/deepseek-v4-pro",
  "xkb-kimi-k3": "tokenbank/Kimi-K3",
  "xkb-kimi-k3.1-pro": "tokenbank/Kimi-K3.1-Pro",
  "xkb-glm-5.3": "tokenbank/GLM-5.3-Flash",
  "xkb-glm-5.4": "tokenbank/GLM-5.4",
  "xkb-nemotron-ultra": "nvidia-group/nvidia/nemotron-3-ultra-550b-a55b",
  "xkb-nemotron-lightning": "nvidia-group/nvidia/nemotron-3.5-lightning-30b-a3b",
  "xkb-nemotron-nano": "nvidia-group/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
  "xkb-nemotron-vl": "nvidia-group/nvidia/nemotron-3.5-super-vl-120b-a12b",
  "xkb-inkling": "nvidia-group/thinkingmachines/inkling-2-small",
  "xkb-minimax-m3": "nvidia-group/minimaxai/minimax-m3.1-flash",
  "xkb-laguna": "nvidia-group/poolside/laguna-xs-2.1",
};

function sha256(s: string): Promise<string> {
  const d = new TextEncoder().encode(s);
  return crypto.subtle.digest("SHA-256", d).then((b) =>
    Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, "0")).join("")
  );
}

// ---- 密码哈希：PBKDF2-SHA256（WebCrypto，Deno 可用），格式 pbkdf2$迭代$盐$哈希 ----
const PBKDF2_ITERATIONS = 100000;

function toB64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s);
}

async function pbkdf2(password: string, salt?: Uint8Array): Promise<string> {
  const enc = new TextEncoder();
  const useSalt = salt ?? crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: useSalt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    key,
    256
  );
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toB64(useSalt)}$${toB64(new Uint8Array(bits))}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = String(stored || "").split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const salt = Uint8Array.from(atob(parts[2]), (c) => c.charCodeAt(0));
  const derived = await pbkdf2(password, salt);
  const a = derived.split("$")[3];
  const b = parts[3];
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json", ...extra },
  });
}

function randomKey(): string {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return "sk_proxy_" + Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");
}

function keyPrefix(k: string): string {
  return k.slice(0, 16) + "..." + k.slice(-4);
}

function db() {
  return createClient(SB_URL, SB_SERVICE, { auth: { persistSession: false } });
}

async function upstreamModels(): Promise<{ id: string }[]> {
  if (!UPSTREAM_KEY) return [];
  const r = await fetch(UPSTREAM + "/v1/models", {
    headers: { Authorization: "Bearer " + UPSTREAM_KEY },
  });
  if (!r.ok) return [];
  const j = await r.json();
  return Array.isArray(j.data) ? j.data : [];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (!UPSTREAM_KEY) {
    return json({ error: "server misconfigured: DSH_UPSTREAM_KEY secret is missing" }, 500);
  }

  const path = new URL(req.url).pathname
    .replace(/^\/functions\/v1\/llm-proxy/, "")
    .replace(/^\/llm-proxy/, "") || "/";
  const seg = path.split("/").filter(Boolean);
  const tail = seg[seg.length - 1] || "";
  const d = db();

  try {
    // ---------------- 表结构自检 ----------------
    if (tail === "schema" && req.method === "GET") {
      const out: Record<string, unknown> = {};
      for (const t of ["llm_users", "llm_api_keys", "llm_usage_logs", "llm_signin_logs"]) {
        const { data, error } = await d.from(t).select("*").limit(1);
        out[t] = error ? { error: error.message } : { sample: data?.[0] ?? null };
      }
      return json(out);
    }

    // ---------------- 健康 / 条款 ----------------
    if (path === "/health" || tail === "health") {
      let upstreamOk = false;
      let modelCount = 0;
      try {
        const r = await fetch(UPSTREAM + "/health", { signal: AbortSignal.timeout(8000) });
        upstreamOk = r.ok;
        if (r.ok) modelCount = (await upstreamModels()).length;
      } catch { /* upstream down */ }
      return json({
        status: "ok",
        upstream: { reachable: upstreamOk, model_count: modelCount },
        brand: BRAND,
        terms: TERMS,
        terms_accepted_required: true,
        daily_checkin_amount: CHECKIN_AMOUNT,
      });
    }

    // ---------------- 模型列表 ----------------
    if (tail === "models" && req.method === "GET") {
      const raw = await upstreamModels();
      const models: Record<string, unknown>[] = [];
      const seen = new Set<string>();
      for (const [alias, target] of Object.entries(ALIASES)) {
        const exists = raw.some((m) => m.id === target);
        models.push({
          id: alias,
          object: "model",
          owned_by: BRAND,
          upstream_model: target,
          available: exists,
        });
        seen.add(target);
      }
      for (const m of raw) {
        if (seen.has(m.id)) continue;
        models.push({ id: m.id, object: "model", owned_by: "upstream" });
      }
      return json({ object: "list", data: models });
    }

    // ---------------- 别名健康 ----------------
    if (tail === "health-aliases" && req.method === "GET") {
      const raw = await upstreamModels();
      const ids = new Set(raw.map((m) => m.id));
      const aliases: Record<string, unknown> = {};
      let ok = 0;
      let unavailable = 0;
      for (const [alias, target] of Object.entries(ALIASES)) {
        const avail = ids.has(target);
        aliases[alias] = { upstream_model: target, status: avail ? "ok" : "unavailable" };
        avail ? ok++ : unavailable++;
      }
      return json({
        object: "alias.health",
        summary: { ok, unavailable },
        aliases,
      });
    }

    // ---------------- 注册 ----------------
    if (tail === "register" && req.method === "POST") {
      const b = await req.json().catch(() => ({}));
      const username = String(b.username || "").trim();
      const email = String(b.email || "").trim();
      const password = String(b.password || "");
      if (!b.accept_terms) {
        return json({ error: "需接受服务条款：仅供学习参考与个人测试，禁止盈利性使用" }, 400);
      }
      if (username.length < 3 || username.length > 32) {
        return json({ error: "用户名需 3-32 位" }, 400);
      }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        return json({ error: "邮箱格式不对" }, 400);
      }
      if (password.length < 6) {
        return json({ error: "密码至少 6 位" }, 400);
      }
      const { data: dupU } = await d.from("llm_users").select("id").eq("username", username).maybeSingle();
      if (dupU) return json({ error: "用户名已存在" }, 400);
      const { data: dupE } = await d.from("llm_users").select("id").eq("email", email).maybeSingle();
      if (dupE) return json({ error: "邮箱已被注册" }, 400);

      // 密码用 PBKDF2 存 password_hash；API Key 哈希单独存 llm_api_keys，两者不再混用
      const passwordHash = await pbkdf2(password);
      const plain = randomKey();
      const keyHash = await sha256(plain);
      const { data: user, error: uerr } = await d
        .from("llm_users")
        .insert({ username, email, password_hash: passwordHash, balance: 0, is_active: true })
        .select("id, username, balance")
        .single();
      if (uerr) return json({ error: "注册失败：" + uerr.message }, 400);
      await d.from("llm_api_keys").insert({
        user_id: user.id,
        key_hash: keyHash,
        prefix: keyPrefix(plain),
        name: "default",
        is_active: true,
      });
      return json({
        api_key: plain,
        prefix: keyPrefix(plain),
        user_id: user.id,
        username: user.username,
        balance: 0,
        terms: TERMS,
      });
    }

    // ---------------- 登录 ----------------
    if (tail === "login" && req.method === "POST") {
      const b = await req.json().catch(() => ({}));
      const username = String(b.username || "").trim();
      const password = String(b.password || "");
      const { data: user } = await d
        .from("llm_users")
        .select("id, username, password_hash, is_active")
        .eq("username", username)
        .maybeSingle();
      if (!user || !user.is_active) return json({ error: "用户名或密码错误" }, 401);
      if (!(await verifyPassword(password, user.password_hash))) {
        return json({ error: "用户名或密码错误" }, 401);
      }

      // 登录轮换出一把新 Key 返回（明文只出现这一次）
      const plain = randomKey();
      const newHash = await sha256(plain);
      const { data: keys } = await d
        .from("llm_api_keys")
        .select("id")
        .eq("user_id", user.id)
        .eq("is_active", true)
        .order("id", { ascending: true })
        .limit(1);
      if (keys && keys.length) {
        await d.from("llm_api_keys").update({ key_hash: newHash, prefix: keyPrefix(plain) }).eq("id", keys[0].id);
      } else {
        await d.from("llm_api_keys").insert({
          user_id: user.id,
          key_hash: newHash,
          prefix: keyPrefix(plain),
          name: "default",
          is_active: true,
        });
      }
      return json({
        api_key: plain,
        prefix: keyPrefix(plain),
        user_id: user.id,
        username: user.username,
        terms: TERMS,
      });
    }

    // ---------------- 以下需要鉴权 ----------------
    const auth = req.headers.get("authorization") || "";
    const bearer = /^Bearer\s+(.+)$/i.exec(auth)?.[1];
    const userKey = bearer || req.headers.get("x-api-key") || "";
    let authUser: { id: number; username: string; balance: number } | null = null;
    let authKey: { id: number } | null = null;

    if (userKey.startsWith("sk_proxy_")) {
      const keyHash = await sha256(userKey);
      const { data: k } = await d
        .from("llm_api_keys")
        .select("id, user_id, is_active, expires_at")
        .eq("key_hash", keyHash)
        .maybeSingle();
      if (k && k.is_active && (!k.expires_at || new Date(k.expires_at).getTime() > Date.now())) {
        const { data: u } = await d
          .from("llm_users")
          .select("id, username, balance, is_active")
          .eq("id", k.user_id)
          .maybeSingle();
        if (u && u.is_active) {
          authUser = u;
          authKey = { id: k.id };
        }
      }
    }

    if (tail === "balance" && req.method === "GET") {
      if (!authUser) return json({ error: "invalid api key" }, 401);
      return json({
        balance: Number(authUser.balance),
        daily_checkin_amount: CHECKIN_AMOUNT,
        terms: TERMS,
      });
    }

    if (tail === "me" && req.method === "GET") {
      if (!authUser) return json({ error: "invalid api key" }, 401);
      return json({
        id: authUser.id,
        username: authUser.username,
        balance: Number(authUser.balance),
        terms: TERMS,
      });
    }

    if (tail === "signin" && req.method === "POST") {
      if (!authUser) return json({ error: "invalid api key" }, 401);
      // 判重按 created_at（UTC 自然日），表里没有 signin_date 列
      const dayStart = new Date();
      dayStart.setUTCHours(0, 0, 0, 0);
      const { data: already } = await d
        .from("llm_signin_logs")
        .select("id")
        .eq("user_id", authUser.id)
        .gte("created_at", dayStart.toISOString())
        .limit(1);
      if (already && already.length) {
        return json({ success: false, message: "今天已经签过到了", amount: 0, balance: Number(authUser.balance) });
      }
      const { error: lerr } = await d.from("llm_signin_logs").insert({
        user_id: authUser.id,
        amount: CHECKIN_AMOUNT,
      });
      if (lerr) {
        return json({ success: false, message: "今天已经签过到了", amount: 0, balance: Number(authUser.balance) });
      }
      // 原子加款（RPC），不做读-改-写
      const { data: newBal, error: berr } = await d.rpc("llm_add_balance", {
        p_user_id: authUser.id,
        p_amount: CHECKIN_AMOUNT,
      });
      if (berr) return json({ error: "加款失败：" + berr.message }, 500);
      return json({
        success: true,
        amount: CHECKIN_AMOUNT,
        balance: Number(newBal ?? Number(authUser.balance) + CHECKIN_AMOUNT),
        message: `签到成功，获得 ${CHECKIN_AMOUNT} 元额度`,
      });
    }

    if (seg[seg.length - 2] === "keys" && req.method === "GET" && tail === "keys") {
      if (!authUser) return json({ error: "invalid api key" }, 401);
      const { data: ks } = await d
        .from("llm_api_keys")
        .select("id, prefix, name, is_active, created_at, last_used")
        .eq("user_id", authUser.id)
        .order("id", { ascending: true });
      return json(ks || []);
    }

    if (seg[seg.length - 2] === "keys" && req.method === "POST" && tail === "keys") {
      if (!authUser) return json({ error: "invalid api key" }, 401);
      const plain = randomKey();
      const keyHash = await sha256(plain);
      const { data: nk, error: kerr } = await d
        .from("llm_api_keys")
        .insert({
          user_id: authUser.id,
          key_hash: keyHash,
          prefix: keyPrefix(plain),
          name: "default",
          is_active: true,
        })
        .select("id, prefix")
        .single();
      if (kerr) return json({ error: "创建失败" }, 400);
      return json({ api_key: plain, prefix: nk.prefix, id: nk.id });
    }

    if (seg[seg.length - 2] === "keys" && req.method === "DELETE") {
      if (!authUser) return json({ error: "invalid api key" }, 401);
      const kid = Number(seg[seg.length - 1]);
      if (!Number.isFinite(kid)) return json({ error: "bad key id" }, 400);
      await d.from("llm_api_keys").update({ is_active: false }).eq("id", kid).eq("user_id", authUser.id);
      return json({ ok: true });
    }

    if (tail === "usage" && req.method === "GET") {
      if (!authUser) return json({ error: "invalid api key" }, 401);
      const limit = Number(new URL(req.url).searchParams.get("limit") || 50);
      const { data: logs } = await d
        .from("llm_usage_logs")
        .select("id, alias, model, endpoint, prompt_tokens, completion_tokens, total_tokens, cost, created_at")
        .eq("user_id", authUser.id)
        .order("id", { ascending: false })
        .limit(Math.min(Math.max(limit, 1), 200));
      return json(logs || []);
    }

    // ---------------- 推理入口 ----------------
    const isChat = tail === "chat" || tail === "completions" || tail === "messages";
    if (isChat && req.method === "POST") {
      const raw = await req.text();
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(raw);
      } catch {
        return json({ error: "invalid json" }, 400);
      }
      if (!authUser) return json({ error: "invalid api key" }, 401);
      if (!authKey) return json({ error: "invalid api key" }, 401);

      // 先原子预扣，失败直接 402；上游失败再原路退回
      const { data: deducted, error: derr } = await d.rpc("llm_deduct_balance", {
        p_user_id: authUser.id,
        p_amount: PRICE_PER_REQUEST,
      });
      if (derr) return json({ error: "扣费失败：" + derr.message }, 500);
      if (!deducted) return json({ error: "额度已用尽" }, 402);

      // 别名映射到 DSH provider-qualified ID
      const requested = String(payload.model || "");
      const target = ALIASES[requested] || requested;
      if (!target.includes("/")) {
        await d.rpc("llm_add_balance", { p_user_id: authUser.id, p_amount: PRICE_PER_REQUEST });
        return json({
          error: {
            message: "A provider-qualified model ID and at least one message are required.",
            type: "invalid_request_error",
            code: "invalid_request_error",
          },
        }, 400);
      }
      payload.model = target;

      const isAnthropic = tail === "messages";
      const targetPath = isAnthropic ? "v1/messages" : "v1/chat/completions";
      const upstreamHeaders: Record<string, string> = {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + UPSTREAM_KEY,
        "X-Gateway-Source": "public",
        "X-Caller-Id": String(authKey.id),
      };
      const av = req.headers.get("anthropic-version");
      if (av) upstreamHeaders["anthropic-version"] = av;

      let resp: Response;
      try {
        resp = await fetch(UPSTREAM + "/" + targetPath, {
          method: "POST",
          headers: upstreamHeaders,
          body: JSON.stringify(payload),
        });
      } catch (e) {
        await d.rpc("llm_add_balance", { p_user_id: authUser.id, p_amount: PRICE_PER_REQUEST });
        return json({ error: "upstream unreachable", detail: String(e) }, 502);
      }

      if (resp.ok) {
        let promptTokens = 0;
        let completionTokens = 0;
        let totalTokens = 0;
        let model = requested;
        try {
          const r = JSON.parse(await resp.clone().text());
          model = String(r.model || target);
          const usage = r.usage || {};
          promptTokens = Number(usage.prompt_tokens ?? usage.input_tokens ?? 0);
          completionTokens = Number(usage.completion_tokens ?? usage.output_tokens ?? 0);
          totalTokens = Number(usage.total_tokens ?? promptTokens + completionTokens);
        } catch { /* stream */ }
        try {
          await d.from("llm_usage_logs").insert({
            user_id: authUser.id,
            api_key_id: authKey.id,
            model,
            endpoint: "/" + targetPath,
            alias: requested,
            upstream: "dsh",
            prompt_tokens: promptTokens,
            completion_tokens: completionTokens,
            total_tokens: totalTokens,
            cost: PRICE_PER_REQUEST,
            ip_address: req.headers.get("cf-connecting-ip") || null,
          });
          await d.from("llm_api_keys").update({ last_used: new Date().toISOString() }).eq("id", authKey.id);
        } catch (e) {
          console.error("meter error", String(e));
        }
      } else {
        // 上游非 2xx：不收费，预扣退回
        await d.rpc("llm_add_balance", { p_user_id: authUser.id, p_amount: PRICE_PER_REQUEST });
      }

      const out = new Headers(cors);
      const ct = resp.headers.get("content-type");
      if (ct) out.set("Content-Type", ct);
      return new Response(resp.body, { status: resp.status, headers: out });
    }

    return json({ error: "not found", path }, 404);
  } catch (e) {
    console.error("unhandled", String(e));
    return json({ error: "internal error", detail: String(e) }, 500);
  }
});