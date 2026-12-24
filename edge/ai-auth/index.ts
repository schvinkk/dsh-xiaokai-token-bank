import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

// DSH 小K 中转站后端 · 真实模型名 + 原子扣费 + 限流 + 贡献者节点
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-api-key, content-type, anthropic-version", "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS" };
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(SB_URL, SB_SERVICE, { auth: { persistSession: false } });
const NVIDIA_BASE = "https://integrate.api.nvidia.com/v1";
const NVIDIA_KEY = Deno.env.get("NVIDIA_API_KEY") || "";
const DSH_BASE = Deno.env.get("DSH_BASE_URL") || "https://gateway.xiaokai-useful-box.us.ci/v1";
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
  try { const r = await fetch(NVIDIA_BASE + "/models", { headers: { "Authorization": "Bearer " + NVIDIA_KEY } }); if (r.ok) { const d = await r.json(); let ids = (d.data || []).map((m: any) => String(m.id)).filter(Boolean);
    if (NVIDIA_ALLOWLIST.length) { ids = ids.filter((id: string) => NVIDIA_ALLOWLIST.some((p) => p.endsWith("*") ? id.startsWith(p.slice(0, -1)) : p.startsWith("*") ? id.endsWith(p.slice(1)) : id === p)); } if (ids.length) { cachedModels = ids; cachedAt = Date.now(); return ids; } } } catch {}
  return FALLBACK_MODELS;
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
function upstreamForModel(model: string) { if (AMD_MODELS.includes(model)) return "amd"; return model.startsWith("deepseek-account/") ? "dsh" : "nvidia"; }
async function upstreamChat(up: string, model: string, payload: any, signal: AbortSignal) {
  const base = up === "dsh" ? DSH_BASE : up === "amd" ? AMD_BASE : NVIDIA_BASE, key = up === "dsh" ? DSH_KEY : up === "amd" ? AMD_KEY : NVIDIA_KEY;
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

  if (p === "/health" && method === "GET") return json({ ok: true, upstreams: [{ name: "nvidia", enabled: true, has_key: Boolean(NVIDIA_KEY) }, { name: "dsh", enabled: true, has_key: Boolean(DSH_KEY) }], daily_checkin_amount: DAILY_CHECKIN, price_in: PRICE_IN, price_out: PRICE_OUT });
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
    const { data: sr } = await db.rpc("recharge_signup_rate", { p_ip: clientIp, p_limit: SIGNUP_LIMIT_PER_HOUR });
    if (sr && (sr as any).ok === false) return json({ detail: "注册过于频繁，请一小时后再试" }, 429);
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
    const ids = await realModels();
    const data = ids.map((id) => ({ id, object: "model", owned_by: id.split("/")[0] }));
    for (const m of DSH_MODELS) data.push({ id: m, object: "model", owned_by: "dsh" });
  if (AMD_KEY) for (const m of AMD_MODELS) if (!data.some((x: any) => x.id === m)) data.push({ id: m, object: "model", owned_by: "amd" });
    try { const { data: nodes } = await db.rpc("online_contributor_models"); const seen = new Set(data.map((x: any) => x.id)); for (const n of ((nodes as any[]) || [])) { const id = String(n.model || ""); if (id && !seen.has(id)) { data.push({ id, object: "model", owned_by: "community" }); seen.add(id); } } } catch {}
    return json({ object: "list", data });
  }
  if (p === "/upstreams" && method === "GET") return json([{ name: "nvidia", base_url: NVIDIA_BASE, enabled: true, model_count: (await realModels()).length, last_error: "" }, { name: "dsh", base_url: DSH_BASE, enabled: true, model_count: DSH_MODELS.length, last_error: "" }]);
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
    if (!model.startsWith("deepseek-account/")) { try { const { data: nodes } = await db.rpc("online_contributor_models"); const hit = ((nodes as any[]) || []).find((n: any) => String(n.model) === model); if (hit && hit.base_url) communityNode = { base_url: String(hit.base_url), api_key: String(hit.api_key || "") }; } catch {} }
    const primary = upstreamForModel(model), isStream = Boolean(body.stream);
    const payload = { ...body }; delete payload.model;
    if (isStream) payload.stream_options = { include_usage: true };
    const order = primary === "amd" ? ["amd", "nvidia", "dsh"] : primary === "dsh" ? ["dsh", "nvidia"] : ["nvidia", "dsh"];
    let resp: Response | null = null, usedUp = communityNode ? "community" : primary, lastErr = "";
    if (communityNode) { try { const r = await fetch(communityNode.base_url.replace(/\/$/, "") + "/chat/completions", { method: "POST", headers: { "Content-Type": "application/json", "Authorization": "Bearer " + communityNode.api_key }, body: JSON.stringify(payload), signal: req.signal }); if (r.ok) resp = r; else lastErr = "community HTTP " + r.status; } catch (e) { lastErr = "community " + String(e); } }
    for (const up of (resp ? [] : order)) { const m = up === "dsh" && primary !== "dsh" ? DSH_MODELS[0] : model; try { const r = await upstreamChat(up, m, payload, req.signal); if (r.ok) { resp = r; usedUp = up; break; } lastErr = "HTTP " + r.status + " " + (await r.text()).slice(0, 200); if (r.status !== 429 && r.status < 500) break; } catch (e) { lastErr = String(e); } }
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
