import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

// DSH 小K 中转站后端 · 真实模型名 + 原子扣费 + 限流 + 贡献者节点
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-api-key, content-type, anthropic-version", "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS" };
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(SB_URL, SB_SERVICE, { auth: { persistSession: false } });
const NVIDIA_BASE = "https://integrate.api.nvidia.com/v1";
const NVIDIA_KEY = Deno.env.get("NVIDIA_API_KEY") || "";
const DSH_BASE = Deno.env.get("DSH_BASE_URL") || "https://gw.xiaokai-useful-box.us.ci/v1";
const DSH_KEY = Deno.env.get("DSH_API_KEY") || "";
const PRICE_IN = 0.002, PRICE_OUT = 0.008, MIN_CHARGE = 0.001, DAILY_CHECKIN = 1.0, NEW_USER_BONUS = 0.0;
const RATE_LIMIT_PER_MIN = 90;
const SIGNUP_LIMIT_PER_HOUR = 3;
function rid() { return crypto.randomUUID(); }
const FALLBACK_MODELS = ["nvidia/nemotron-3-ultra-550b-a55b","nvidia/nemotron-3.5-lightning-30b-a3b","nvidia/nemotron-3.5-bolt-e4b","nvidia/nemotron-3-nano-omni-30b-a3b-reasoning","nvidia/nemotron-3.5-super-vl-120b-a12b","moonshotai/kimi-k3.1-pro","minimaxai/minimax-m3.1-flash","qwen/qwen4-35b-a3b","z-ai/glm-5.3-flash","stepfun-ai/step-5-preview","thinkingmachines/inkling-2-mini","thinkingmachines/inkling-2-small","perplexity-ai/pplx-decider-v1.3","poolside/laguna-xs-2.1","google/gemma-3-12b-it","google/gemma-3-4b-it","bigcode/starcoder2-15b"];
const DSH_MODELS = ["deepseek-account/deepseek-chat","deepseek-account/deepseek-reasoner"];
const AMD_BASE = "https://developer.amd.com.cn/radeon/api/v1";
const AMD_KEY = Deno.env.get("AMD_API_KEY") || "";
const AMD_MODELS = ["DeepSeek-V4.1-Flash", "DeepSeek-V4-Flash", "GLM-5.3-Flash", "Hy4-flash", "MiMo-V2.6-Flash", "MiniCPM5-2B", "MiniCPM-V-4.7-1B", "MiniCPM-V-4.7-35B-A3B", "Qwen3.8-27B", "Qwen3.8-Flash-Next", "Qwen4-35B-A3B"];
const NVIDIA_ALLOWLIST = (Deno.env.get("NVIDIA_ALLOWLIST") || "").split(",").map((s) => s.trim()).filter(Boolean);
let cachedModels: string[] = [], cachedAt = 0;
async function realModels(): Promise<string[]> {
  if (cachedModels.length && Date.now() - cachedAt < 600000) return cachedModels;
  try { const c = await upstreamCred("nvidia"); const r = await fetch(c.base.replace(/\/$/, "") + "/models", { headers: { "Authorization": "Bearer " + c.key } }); if (r.ok) { const d = await r.json(); let ids = (d.data || []).map((m: any) => String(m.id)).filter(Boolean);
    if (NVIDIA_ALLOWLIST.length) { ids = ids.filter((id: string) => NVIDIA_ALLOWLIST.some((p) => p.endsWith("*") ? id.startsWith(p.slice(0, -1)) : p.startsWith("*") ? id.endsWith(p.slice(1)) : id === p)); } if (ids.length) { cachedModels = ids; cachedAt = Date.now(); return ids; } } } catch {}
  return FALLBACK_MODELS;
}
const upstreamCredCache: Map<string, { at: number; cred: { base: string; key: string } }> = new Map();

async function upstreamCred(provider: "amd" | "nvidia"): Promise<{ base: string; key: string }> {
  const cached = upstreamCredCache.get(provider);
  if (cached && Date.now() - cached.at < 300000) return cached.cred;
  const envKey = provider === "amd" ? Deno.env.get("AMD_API_KEY") : Deno.env.get("NVIDIA_API_KEY");
  const envBase = provider === "amd" ? Deno.env.get("AMD_BASE_URL") : Deno.env.get("NVIDIA_BASE_URL");
  const defBase = provider === "amd" ? AMD_BASE : NVIDIA_BASE;
  const candidates: { base: string; key: string }[] = [];
  if (envKey) candidates.push({ base: envBase || defBase, key: envKey });
  try {
    const { data } = await db.from("llm_upstream_credentials").select("base_url, api_key").eq("provider", provider).maybeSingle();
    const row = (data as any) || null;
    if (row && row.api_key) candidates.push({ base: String(row.base_url), key: String(row.api_key) });
  } catch {}
  if (!candidates.length) {
    const cred = { base: defBase, key: "" };
    upstreamCredCache.set(provider, { at: Date.now(), cred });
    return cred;
  }
  /* 环境里的 secret 可能是旧的失效 key，表里的才是新的。
     选 key 不能在请求路径上发探测请求（Supabase 免费实例资源有限），
     所以：先用数据库里的（通常最新），后台再验证哪个能用。 */
  const picked = candidates[candidates.length - 1];
  upstreamCredCache.set(provider, { at: Date.now(), cred: picked });
  void validateCredInBackground(provider, candidates);
  return picked;
}

const credValidation: Map<string, number> = new Map();
async function validateCredInBackground(provider: string, candidates: { base: string; key: string }[]) {
  if (credValidation.get(provider) && Date.now() - credValidation.get(provider)! < 120000) return;
  credValidation.set(provider, Date.now());
  for (const c of candidates) {
    try {
      const r = await fetch(c.base.replace(/\/$/, "") + "/models", {
        headers: { Authorization: "Bearer " + c.key },
        signal: AbortSignal.timeout(provider === "amd" ? 25000 : 12000),
      });
      if (r.ok) {
        upstreamCredCache.set(provider, { at: Date.now(), cred: c });
        credValidation.set(provider, 0);
        return;
      }
    } catch {}
  }
}

let upstreamRefreshInFlight = false;
async function refreshUpstreamsInBackground() {
  if (upstreamRefreshInFlight) return;
  upstreamRefreshInFlight = true;
  (async () => {
    try {
      const node = await dshNode();
      const [nvc, amdc] = await Promise.all([upstreamCred("nvidia"), upstreamCred("amd")]);
      await Promise.all([
        probeProvider("nvidia", nvc.base, nvc.key, 12000),
        probeProvider("amd", amdc.base, amdc.key, 40000),
        probeProvider("dsh", node ? node.base : DSH_BASE, node ? node.key : DSH_KEY, 12000),
      ]);
    } catch {} finally {
      upstreamRefreshInFlight = false;
    }
  })();
}

let amdModelSet: Set<string> | null = null;
async function isAmdModel(model: string): Promise<boolean> {
  if (!amdModelSet) {
    const list = await amdModels();
    amdModelSet = new Set(list);
  }
  return amdModelSet.has(model);
}

const GATEWAY_MODEL_PREFIXES = ["trae", "trae-vision", "tabbit", "tabbit-vision", "lingxi-cn", "lingxi-cn-vision",
  "raccoon", "raccoon-vision", "loomy", "loomy-vision",
  "nvidia-group", "nvidia-group-vision", "deepseek-account", "nvidia"];

function isGatewayModel(model: string): boolean {
  const head = model.split("/")[0];
  return GATEWAY_MODEL_PREFIXES.indexOf(head) >= 0;
}

let cachedGwModels: string[] = [], cachedGwAt = 0;
async function gatewayModels(): Promise<string[]> {
  if (cachedGwModels.length && Date.now() - cachedGwAt < 300000) return cachedGwModels;
  const node = await dshNode();
  if (!node || !node.base) return [];
  try {
    const r = await fetch(node.base.replace(/\/$/, "") + "/models?admin=1", {
      headers: { Authorization: "Bearer " + node.key },
      signal: AbortSignal.timeout(15000),
    });
    if (r.ok) {
      const d = await r.json();
      const ids = (d.data || []).map((m: any) => String(m.id || "")).filter(Boolean);
      if (ids.length) { cachedGwModels = ids; cachedGwAt = Date.now(); return ids; }
    }
  } catch {}
  return cachedGwModels;
}

let cachedModelList: any[] = [], cachedModelListAt = 0;

let amdProbeInFlight = false;
async function amdReachability(): Promise<boolean> {
  const cached = providerProbeCache.get("amd");
  if (cached) return !!cached.reachable;
  if (!amdProbeInFlight) {
    amdProbeInFlight = true;
    (async () => {
      try {
        const c = await upstreamCred("amd");
        await probeProvider("amd", c.base, c.key, 40000);
      } catch {} finally {
        amdProbeInFlight = false;
      }
    })();
  }
  return false;
}

let cachedAmdModels: string[] = [], cachedAmdAt = 0;
async function amdModels(): Promise<string[]> {
  if (cachedAmdModels.length && Date.now() - cachedAmdAt < 600000) return cachedAmdModels;
  try {
    const c = await upstreamCred("amd");
    if (!c.key) return AMD_MODELS;
    const r = await fetch(c.base.replace(/\/$/, "") + "/models", { headers: { Authorization: "Bearer " + c.key } });
    if (r.ok) {
      const d = await r.json();
      const raw = (d.data || []).map((m: any) => String(m.id || m.name || "")).filter(Boolean);
      /* 只保留聊天模型：Embedding / Handbook / Clef 等在 /chat/completions 会返回 400 */
      const NON_CHAT = /embedding|handbook|clef|rerank|whisper|tts|vision-only/i;
      const ids = raw.filter((id: string) => !NON_CHAT.test(id));
      if (ids.length) { cachedAmdModels = ids; cachedAmdAt = Date.now(); return ids; }
    }
  } catch {}
  return AMD_MODELS;
}

async function dshNode(): Promise<{ base: string; key: string } | null> {
  try {
    const { data } = await db.rpc("online_contributor_models");
    const rows = (data as any[]) || [];
    for (const r of rows) {
      if (r && r.base_url) return { base: String(r.base_url), key: String(r.api_key || "") };
    }
  } catch {}
  return null;
}

const providerProbeCache = new Map<string, { at: number; reachable: boolean; status?: number; error?: string }>();
async function probeProvider(name: string, base: string, key: string, timeoutMs = 15000) {
  if (!key) return { name, configured: false, reachable: false };
  const cached = providerProbeCache.get(name);
  const cacheMs = cached && cached.reachable ? 60000 : 20000;
  if (cached && Date.now() - cached.at < cacheMs) {
    return { name, configured: true, reachable: cached.reachable, status: cached.status, error: cached.error };
  }
  try {
    const cleanBase = base.endsWith("/") ? base.slice(0, -1) : base;
    const response = await fetch(cleanBase + "/models", {
      method: "GET", headers: { Authorization: "Bearer " + key },
      redirect: "manual", signal: AbortSignal.timeout(timeoutMs)
    });
    const result = { at: Date.now(), reachable: response.ok, status: response.status,
      error: response.ok ? undefined : response.status === 401 || response.status === 403 ? "invalid_key" : "http_" + response.status };
    providerProbeCache.set(name, result);
    return { name, configured: true, reachable: result.reachable, status: result.status, error: result.error };
  } catch {
    const result = { at: Date.now(), reachable: false, error: "network_error" };
    providerProbeCache.set(name, result);
    return { name, configured: true, reachable: false, error: result.error };
  }
}

function json(body: unknown, status = 200) { return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } }); }
async function sha256(s: string) { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, "0")).join(""); }
function newKey() { return "sk_proxy_" + crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "").slice(0, 16); }
function bearer(req: Request) { const a = req.headers.get("authorization") || ""; return /^Bearer\s+(.+)$/i.exec(a)?.[1] || req.headers.get("x-api-key") || ""; }
async function bcryptHash(p: string) { const { data, error } = await db.rpc("ai_bcrypt_hash", { p }); if (error) throw error; return String(data); }
async function bcryptVerify(p: string, h: string) { const { data, error } = await db.rpc("ai_bcrypt_verify", { p, h }); return !error && Boolean(data); }
async function findUserByKey(key: string) {
  if (!key.startsWith("sk_proxy_")) return null;
  const hash = await sha256(key);
  const { data: k } = await db.from("llm_api_keys").select("id, user_id, is_active, expires_at").eq("key_hash", hash).maybeSingle();
  if (!k || !k.is_active) return null;
  if (k.expires_at && new Date(k.expires_at).getTime() < Date.now()) return null;
  const { data: u } = await db.from("llm_users").select("id, username, email, is_active, balance, created_at").eq("id", k.user_id).maybeSingle();
  if (!u || !u.is_active) return null;
  return { key: k, user: u };
}
function computeCost(p: number, c: number) { return Math.max(MIN_CHARGE, Math.round(((p / 1000) * PRICE_IN + (c / 1000) * PRICE_OUT) * 1e6) / 1e6); }
function upstreamForModel(model: string) {
  if (AMD_MODELS.includes(model)) return "amd";
  /* tokenbank/<model> 是 AMD 模型的带前缀别名 */
  if (model.startsWith("tokenbank/")) return "amd";
  if (model.startsWith("tokenbank-vision/")) return "amd";
  if (isGatewayModel(model)) return "dsh";
  return "nvidia";
}
async function resolveUpstream(model: string): Promise<string> {
  if (await isAmdModel(model)) return "amd";
  return upstreamForModel(model);
}
async function upstreamChat(up: string, model: string, payload: any, signal: AbortSignal, override?: { base: string; key: string }) {
  let base = override ? override.base : up === "dsh" ? DSH_BASE : up === "amd" ? AMD_BASE : NVIDIA_BASE;
  let key = override ? override.key : up === "dsh" ? DSH_KEY : up === "amd" ? AMD_KEY : NVIDIA_KEY;
  if (!override && (up === "amd" || up === "nvidia")) {
    const c = await upstreamCred(up);
    base = c.base; key = c.key;
  }
  return await fetch(base.replace(/\/$/, "") + "/chat/completions", { method: "POST", headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key }, body: JSON.stringify({ ...payload, model }), signal });
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const raw = new URL(req.url).pathname, method = req.method;
  let p = raw;
  if (raw.includes("/node/register")) p = "/node/register";
  else if (raw.includes("/node/heartbeat")) p = "/node/heartbeat";
  else if (raw.includes("/node/models")) p = "/node/models";
  else if (raw.includes("/auth/register")) p = "/auth/register";
  else if (raw.includes("/auth/login")) p = "/auth/login";
  else if (raw.includes("/auth/balance")) p = "/auth/balance";
  else if (raw.includes("/auth/signin")) p = "/auth/signin";
  else if (raw.includes("/auth/redeem")) p = "/auth/redeem";
  else if (raw.includes("/auth/usage")) p = "/auth/usage";
  else if (raw.includes("/auth/me")) p = "/auth/me";
  else if (raw.includes("/auth/keys/")) p = "/auth/keys/" + raw.split("/auth/keys/").pop();
  else if (raw.includes("/auth/keys")) p = "/auth/keys";
  else if (raw.includes("/v1/chat/completions")) p = "/v1/chat/completions";
  else if (raw.includes("/v1/models")) p = "/v1/models";
  else if (raw.includes("/upstreams")) p = "/upstreams";
  else if (raw.includes("/health")) p = "/health";

  if (p === "/health" && method === "GET") {
    const node = await dshNode();
    const [nvc, amdc] = await Promise.all([upstreamCred("nvidia"), upstreamCred("amd")]);
    /* 上游探测全部放后台：Supabase 免费实例在请求路径上并发探测会 546 */
    const cachedOf = (n: string) => {
      const c = providerProbeCache.get(n);
      return c ? { name: n, configured: true, reachable: !!c.reachable, status: c.status, error: c.error }
               : { name: n, configured: true, reachable: true, status: undefined };
    };
    const nvidia = cachedOf("nvidia");
    const amd = cachedOf("amd");
    const dsh = cachedOf("dsh");
    void refreshUpstreamsInBackground();
    return json({ ok: nvidia.reachable || amd.reachable, upstreams: [nvidia, amd, dsh],
      daily_checkin_amount: DAILY_CHECKIN, price_in: PRICE_IN, price_out: PRICE_OUT });
  }
  if (p === "/node/register" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const token = String(b.token || "");
    if (!token || token.length < 16) return json({ ok: false, reason: "bad token" }, 400);
    const { data, error } = await db.rpc("node_register", { p_token: token, p_label: String(b.label || "DSH device"), p_base_url: String(b.base_url || ""), p_api_key: String(b.api_key || ""), p_models: b.models || [] });
    if (error) return json({ ok: false, reason: String(error.message) }, 500);
    return json(data);
  }
  if (p === "/node/heartbeat" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const { data } = await db.rpc("node_heartbeat", { p_token: String(b.token || ""), p_models: b.models || [], p_base_url: b.base_url || null, p_api_key: b.api_key || null });
    return json(data);
  }
  if (p === "/node/models" && method === "GET") {
    const { data } = await db.rpc("online_contributor_models");
    const nodes = (data as any[]) || [];
    const models = [...new Set(nodes.map((n: any) => String(n.model)).filter(Boolean))];
    return json({ object: "list", data: models.map((id) => ({ id, object: "model", owned_by: "community" })) });
  }
  if (p === "/auth/register" && method === "POST") {
    // 同 IP 每小时最多 3 个账号：没有这条就能批量注册薅签到额度
    const clientIp = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const { data: sr, error: sre } = await db.rpc("recharge_signup_rate", { p_ip: clientIp, p_limit: SIGNUP_LIMIT_PER_HOUR });
    /* 限流 RPC 出错时必须拒绝：放行等于批量注册薅签到额度 */
    if (sre || !sr) return json({ detail: "注册服务暂时不可用，请稍后再试" }, 503);
    if ((sr as any).ok === false) return json({ detail: "注册过于频繁，请一小时后再试" }, 429);
    const b = await req.json();
    const username = String(b.username || "").trim(), email = String(b.email || "").trim(), password = String(b.password || "");
    if (!username || !password) return json({ detail: "用户名和密码必填" }, 400);
    if (username.length < 3) return json({ detail: "用户名至少 3 位" }, 400);
    if (password.length < 6) return json({ detail: "密码至少 6 位" }, 400);
    const { data: exists } = await db.from("llm_users").select("id").or(`username.eq.${username},email.eq.${email || "__none__"}`).maybeSingle();
    if (exists) return json({ detail: "用户名或邮箱已存在" }, 409);
    let hash: string; try { hash = await bcryptHash(password); } catch { return json({ detail: "密码处理失败" }, 500); }
    const { data: user, error: ue } = await db.from("llm_users").insert({ username, email: email || (username + "@local"), password_hash: hash, is_active: true, balance: NEW_USER_BONUS }).select("id, username, balance").single();
    if (ue || !user) return json({ detail: "注册失败" }, 500);
    const key = newKey();
    const { error: ke } = await db.from("llm_api_keys").insert({ user_id: user.id, key_hash: await sha256(key), prefix: key.slice(0, 12), name: "default", is_active: true });
    if (ke) return json({ detail: "创建密钥失败" }, 500);
    return json({ api_key: key, prefix: key.slice(0, 12), username: user.username, balance: user.balance });
  }
  if (p === "/auth/login" && method === "POST") {
    const b = await req.json();
    const username = String(b.username || "").trim(), password = String(b.password || "");
    const { data: u } = await db.from("llm_users").select("id, username, password_hash, is_active, balance").eq("username", username).maybeSingle();
    if (!u || !u.is_active) return json({ detail: "用户不存在或已禁用" }, 401);
    if (!(await bcryptVerify(password, u.password_hash))) return json({ detail: "密码错误" }, 401);
    const key = newKey();
    await db.from("llm_api_keys").insert({ user_id: u.id, key_hash: await sha256(key), prefix: key.slice(0, 12), name: "login", is_active: true });
    return json({ api_key: key, prefix: key.slice(0, 12), username: u.username, balance: u.balance });
  }
  if (p === "/v1/models" && method === "GET") {
    if (cachedModelList.length && Date.now() - cachedModelListAt < 300000) {
      return json({ object: "list", data: cachedModelList });
    }
    const ids = await realModels();
    const data = ids.map((id) => ({ id, object: "model", owned_by: id.split("/")[0] }));
    /* dsh 网关的完整模型列表（trae/tabbit/灵犀/tokenbank/nvidia-group/deepseek-account ...） */
    const gwModels = await gatewayModels();
    for (const m of gwModels) {
      if (!data.some((x: any) => x.id === m)) data.push({ id: m, object: "model", owned_by: "dsh" });
    }
    const amdList = await amdModels();
    const amdCached = providerProbeCache.get("amd");
    if (amdCached ? amdCached.reachable : true) {
      for (const m of amdList) if (!data.some((x: any) => x.id === m)) data.push({ id: m, object: "model", owned_by: "amd" });
    }
    try { const { data: nodes } = await db.rpc("online_contributor_models"); const seen = new Set(data.map((x: any) => x.id)); for (const n of ((nodes as any[]) || [])) { const id = String(n.model || ""); if (id && !seen.has(id)) { data.push({ id, object: "model", owned_by: "community" }); seen.add(id); } } } catch {}
    cachedModelList = data; cachedModelListAt = Date.now();
    return json({ object: "list", data });
  }
  if (p === "/upstreams" && method === "GET") {
    const [nvidia, amd, dsh] = await Promise.all([
      probeProvider("nvidia", NVIDIA_BASE, NVIDIA_KEY),
      probeProvider("amd", AMD_BASE, AMD_KEY),
      probeProvider("dsh", (await dshNode())?.base || DSH_BASE, (await dshNode())?.key || DSH_KEY)
    ]);
    return json([
      { name: "nvidia", base_url: NVIDIA_BASE, enabled: nvidia.reachable, model_count: nvidia.reachable ? (await realModels()).length : 0, last_error: nvidia.reachable ? "" : "upstream_unreachable" },
      { name: "amd", base_url: AMD_BASE, enabled: amd.reachable, model_count: amd.reachable ? AMD_MODELS.length : 0, last_error: amd.reachable ? "" : "upstream_unreachable" },
      { name: "dsh", base_url: DSH_BASE, enabled: dsh.reachable, model_count: dsh.reachable ? DSH_MODELS.length : 0, last_error: dsh.reachable ? "" : "upstream_unreachable" }
    ]);
  }
  const who = await findUserByKey(bearer(req));
  if (!who) return json({ detail: "未登录或密钥无效" }, 401);
  if (p === "/auth/balance" && method === "GET") return json({ balance: Number(who.user.balance), daily_checkin_amount: DAILY_CHECKIN, price_in: PRICE_IN, price_out: PRICE_OUT });
  if (p === "/auth/me" && method === "GET") return json({ id: who.user.id, username: who.user.username, email: who.user.email, is_active: who.user.is_active, balance: Number(who.user.balance), created_at: who.user.created_at });
  if (p === "/auth/signin" && method === "POST") {
    // 判重与加款放同一个事务：原来的「读余额→写回」会被并发扣费覆盖掉
    const { data: sr, error: serr } = await db.rpc("recharge_signin", { p_user_id: who.user.id, p_amount: DAILY_CHECKIN });
    if (serr) return json({ success: false, amount: 0, message: "签到失败", balance: Number(who.user.balance) }, 500);
    const res = (sr || {}) as any;
    if (!res.ok) return json({ success: false, amount: 0, message: "今天已签到", balance: Number(who.user.balance) });
    return json({ success: true, amount: DAILY_CHECKIN, message: "签到成功，赠送 " + DAILY_CHECKIN + " 元", balance: Number(res.balance) });
  }
  if (p === "/auth/redeem" && method === "POST") {
    const b = await req.json().catch(() => ({}));
    const code = String(b.code || "").trim();
    if (!code) return json({ success: false, message: "请输入邀请码" }, 400);
    const { data, error } = await db.rpc("redeem_invite_code", { p_user_id: who.user.id, p_code: code });
    if (error) return json({ success: false, message: "兑换失败" }, 500);
    return json(data);
  }
  if (p === "/auth/keys" && method === "GET") { const { data } = await db.from("llm_api_keys").select("id, prefix, name, is_active, last_used, created_at").eq("user_id", who.user.id).order("id"); return json(data || []); }
  if (p === "/auth/keys" && method === "POST") { const key = newKey(); await db.from("llm_api_keys").insert({ user_id: who.user.id, key_hash: await sha256(key), prefix: key.slice(0, 12), name: "new", is_active: true }); return json({ api_key: key, prefix: key.slice(0, 12) }); }
  if (p.startsWith("/auth/keys/") && method === "DELETE") { const id = Number(p.split("/").pop()); await db.from("llm_api_keys").delete().eq("id", id).eq("user_id", who.user.id); return json({ ok: true }); }
  if (p === "/auth/usage" && method === "GET") { const { data } = await db.from("llm_usage_logs").select("id, model, endpoint, prompt_tokens, completion_tokens, total_tokens, cost, created_at").eq("user_id", who.user.id).order("created_at", { ascending: false }).limit(100); return json(data || []); }
  if (p === "/v1/chat/completions" && method === "POST") {
    const balance = Number(who.user.balance);
    if (balance <= 0) return json({ detail: "额度已用尽，请签到或用邀请码兑换后再试" }, 402);
    const { data: rl } = await db.rpc("recharge_rate_limit", { p_user_id: who.user.id, p_limit: RATE_LIMIT_PER_MIN });
    if (rl && (rl as any).ok === false) return json({ detail: "请求太频繁，请稍后再试" }, 429);
    const requestId = rid();
    let body: any; try { body = await req.json(); } catch { return json({ detail: "请求体不是合法 JSON" }, 400); }
    const model = String(body.model || "");
    if (!model) return json({ detail: "缺少 model" }, 400);
    let communityNode: any = null;
    try { const { data: nodes } = await db.rpc("online_contributor_models"); const hit = ((nodes as any[]) || []).find((n: any) => String(n.model) === model); if (hit && hit.base_url) communityNode = { base_url: String(hit.base_url), api_key: String(hit.api_key || "") }; } catch {}
    const primary = await resolveUpstream(model), isStream = Boolean(body.stream);
    const payload = { ...body }; delete payload.model;
    if (isStream) payload.stream_options = { include_usage: true };
    const order = primary === "amd" ? ["amd", "nvidia", "dsh"] : primary === "dsh" ? ["dsh", "nvidia"] : ["nvidia", "dsh"];
    let resp: Response | null = null, usedUp = communityNode ? "community" : primary, lastErr = "";
    if (communityNode) { try { const r = await fetch(communityNode.base_url.replace(/\/$/, "") + "/chat/completions", { method: "POST", headers: { "Content-Type": "application/json", "Authorization": "Bearer " + communityNode.api_key }, body: JSON.stringify(payload), signal: req.signal }); if (r.ok) resp = r; else lastErr = "community HTTP " + r.status; } catch (e) { lastErr = "community " + String(e); } }
    const chatNode = await dshNode();
    for (const up of (resp ? [] : order)) {
      let m = up === "dsh" && primary !== "dsh" ? DSH_MODELS[0] : model;
      /* AMD 用裸模型名 */
      if (up === "amd" && (m.startsWith("tokenbank/") || m.startsWith("tokenbank-vision/"))) {
        m = m.slice(m.indexOf("/") + 1);
      } try { const r = await upstreamChat(up, m, payload, req.signal, up === "dsh" ? chatNode : undefined); if (r.ok) { resp = r; usedUp = up; break; } lastErr = "HTTP " + r.status + " " + (await r.text()).slice(0, 200); if (r.status !== 429 && r.status < 500) break; } catch (e) { lastErr = String(e); } }
    if (!resp) return json({ detail: "上游不可用：" + lastErr }, 502);
    const chargeAndLog = async (pt: number, ct: number, tt: number) => { const cost = computeCost(pt, ct); try { await db.rpc("recharge_charge", { p_user_id: who.user.id, p_key_id: who.key.id, p_cost: cost, p_model: model, p_prompt_tokens: pt, p_completion_tokens: ct, p_total_tokens: tt, p_request_id: requestId, p_upstream: usedUp, p_latency_ms: 0 }); } catch (e) { console.error("meter error", String(e)); } };
    if (!isStream) { let data: any; try { data = await resp.json(); } catch { return json({ detail: "上游返回非 JSON" }, 502); } const u = data.usage || {}, pt = Number(u.prompt_tokens ?? 0), ct = Number(u.completion_tokens ?? 0); await chargeAndLog(pt, ct, Number(u.total_tokens ?? (pt + ct))); if (data && typeof data === "object") data.model = model; const out = new Headers({ ...cors, "Content-Type": "application/json; charset=utf-8" }); out.set("X-Upstream", usedUp); out.set("X-Cost", String(computeCost(pt, ct))); out.set("X-Request-Id", requestId); return new Response(JSON.stringify(data), { status: 200, headers: out }); }
    const decoder = new TextDecoder(); let buffer = "", pt = 0, ct = 0, tt = 0;
    const sseStream = new ReadableStream({ async start(controller) { const reader = resp!.body!.getReader(); try { while (true) { const { done, value } = await reader.read(); if (done) break; controller.enqueue(value); buffer += decoder.decode(value, { stream: true }); let idx: number; while ((idx = buffer.indexOf("\n")) >= 0) { const line = buffer.slice(0, idx).trim(); buffer = buffer.slice(idx + 1); if (!line.startsWith("data:")) continue; const ps = line.slice(5).trim(); if (ps === "[DONE]") continue; try { const c = JSON.parse(ps); if (c.usage) { pt = Number(c.usage.prompt_tokens ?? pt); ct = Number(c.usage.completion_tokens ?? ct); tt = Number(c.usage.total_tokens ?? (pt + ct)); } } catch {} } } } catch (e) { controller.error(e); } finally { controller.close(); await chargeAndLog(pt, ct, tt || (pt + ct)); } } });
    const out = new Headers({ ...cors, "Content-Type": "text/event-stream; charset=utf-8" });
    out.set("Cache-Control", "no-cache"); out.set("X-Upstream", usedUp); out.set("X-Request-Id", requestId);
    return new Response(sseStream, { status: 200, headers: out });
  }
  return json({ detail: "not found", p }, 404);
});
