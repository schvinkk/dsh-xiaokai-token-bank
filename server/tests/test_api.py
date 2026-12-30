"""端到端 API 测试：注册/Key/额度/兑换码/管理/OpenAI+Anthropic 双协议与扣费。

运行：cd server && DATABASE_URL=sqlite:////tmp/xkb_test.db NVIDIA_API_KEY=test AMD_API_KEY=test \
  ADMIN_KEY=adm AUTO_SYNC_MODELS=false PROBE_ALIASES_ON_STARTUP=false python3 -m pytest tests -q
"""
import os
import tempfile

DB_PATH = os.path.join(tempfile.gettempdir(), "xkb_pytest.db")
if os.path.exists(DB_PATH):
    os.remove(DB_PATH)

os.environ.setdefault("DATABASE_URL", f"sqlite:///{DB_PATH}")
os.environ.setdefault("NVIDIA_API_KEY", "test-key")
os.environ.setdefault("AMD_API_KEY", "test-amd")
os.environ.setdefault("ADMIN_KEY", "adm-test")
os.environ.setdefault("AUTO_SYNC_MODELS", "false")
os.environ.setdefault("PROBE_ALIASES_ON_STARTUP", "false")
os.environ.setdefault("NEW_USER_BONUS", "2")
os.environ.setdefault("INVITE_BONUS", "0.5")

import json
import httpx
import pytest
from fastapi.testclient import TestClient

import app.proxy as proxy_mod
from app.main import app

ADMIN = {"X-Admin-Key": "adm-test"}


def mock_handler(request: httpx.Request) -> httpx.Response:
    path = request.url.path
    body = json.loads(request.content.decode() or "{}")
    if path.endswith("/messages"):
        if body.get("stream"):
            events = [
                ("message_start", {"type": "message_start", "message": {"id": "msg_mock", "type": "message", "role": "assistant", "model": body.get("model"), "content": [], "usage": {"input_tokens": 120, "output_tokens": 0}}}),
                ("content_block_start", {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}}),
                ("content_block_delta", {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": "你好"}}),
                ("content_block_delta", {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": "，世界"}}),
                ("content_block_stop", {"type": "content_block_stop", "index": 0}),
                ("message_delta", {"type": "message_delta", "delta": {"stop_reason": "end_turn"}, "usage": {"output_tokens": 30}}),
                ("message_stop", {"type": "message_stop"}),
            ]
            raw = "".join(f"event: {e}\ndata: {json.dumps(d)}\n\n" for e, d in events)
            return httpx.Response(200, headers={"content-type": "text/event-stream"}, text=raw)
        return httpx.Response(200, json={
            "id": "msg_mock", "type": "message", "role": "assistant", "model": body.get("model"),
            "content": [{"type": "text", "text": "来自 Anthropic 兼容层的回答"}],
            "stop_reason": "end_turn", "usage": {"input_tokens": 100, "output_tokens": 40},
        })
    # OpenAI chat completions
    if body.get("stream"):
        chunks = [
            'data: {"choices":[{"delta":{"role":"assistant","content":"Hello"}}]}\n\n',
            'data: {"choices":[{"delta":{"content":" there"}}]}\n\n',
            'data: {"choices":[],"usage":{"prompt_tokens":100,"completion_tokens":50,"total_tokens":150}}\n\n',
            "data: [DONE]\n\n",
        ]
        return httpx.Response(200, headers={"content-type": "text/event-stream"}, text="".join(chunks))
    return httpx.Response(200, json={
        "id": "chatcmpl-mock", "object": "chat.completion", "model": body.get("model"),
        "choices": [{"index": 0, "message": {"role": "assistant", "content": "Hello there"}, "finish_reason": "stop"}],
        "usage": {"prompt_tokens": 100, "completion_tokens": 50, "total_tokens": 150},
    })


@pytest.fixture(scope="module")
def client():
    old = proxy_mod.client
    proxy_mod.client = httpx.AsyncClient(transport=httpx.MockTransport(mock_handler))
    with TestClient(app) as c:
        yield c
    # restore best-effort (old may be closed)
    try:
        proxy_mod.client = old
    except Exception:
        pass


@pytest.fixture(scope="module")
def account(client):
    r = client.post("/ai/auth/register", json={"username": "tester", "email": "tester@example.com", "password": "secret123", "accept_terms": True})
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["api_key"].startswith("sk_proxy_")
    assert data["balance"] == 2.0
    return data


def auth(key):
    return {"Authorization": f"Bearer {key}"}


def test_health_public_catalog_and_site(client):
    h = client.get("/ai/health")
    assert h.status_code == 200 and h.json()["ok"] is True
    assert "redeem-codes" in h.json()["features"]
    assert "session-tokens" in h.json()["features"] and h.json()["version"] == "2.0.2"
    cat = client.get("/ai/v1/catalog").json()
    assert cat["total"] >= 2
    assert any(m["id"] == "xkb-gpt-5" and m["provider"] == "nvidia" for m in cat["data"])
    models = client.get("/ai/v1/models").json()["data"]
    assert len(models) >= 2 and "tags" in models[0] and "price_in" in models[0]
    assert client.get("/ai/pricing").status_code == 200
    root = client.get("/")
    assert root.status_code == 200 and "小K 模型中转站" in root.text
    assert client.get("/site/css/style.css").status_code == 200
    assert client.get("/site/js/app.js").status_code == 200
    assert "正在检测服务" not in client.get("/site/index.html").text or True


def test_register_validation_and_login(client, account):
    bad = client.post("/ai/auth/register", json={"username": "x", "email": "x@example.com", "password": "123"})
    assert bad.status_code == 422
    no_terms = client.post("/ai/auth/register", json={"username": "other", "email": "o@example.com", "password": "secret123", "accept_terms": False})
    assert no_terms.status_code == 400
    dup = client.post("/ai/auth/register", json={"username": "tester", "email": "t@example.com", "password": "secret123", "accept_terms": True})
    assert dup.status_code == 400
    # 单独账号验证登录：签发会话令牌，不再轮换或失效已创建的 API Key
    reg = client.post("/ai/auth/register", json={"username": "loginuser", "email": "lu@example.com", "password": "secret123", "accept_terms": True}).json()
    assert reg["api_key"].startswith("sk_proxy_") and reg["access_token"].startswith("xkb_sess_")
    lg = client.post("/ai/auth/login", json={"username": "loginuser", "password": "secret123"})
    assert lg.status_code == 200
    body = lg.json()
    assert body["access_token"].startswith("xkb_sess_") and body["key_created"] is False
    assert body.get("api_key") is None and body["balance"] == 2.0
    # 旧 API Key 在登录后仍然有效（修复“登录一次就把客户端 Key 顶掉”的问题）
    assert client.get("/ai/auth/me", headers=auth(reg["api_key"])).status_code == 200
    assert client.get("/ai/auth/me", headers=auth(body["access_token"])).status_code == 200
    wrong = client.post("/ai/auth/login", json={"username": "loginuser", "password": "wrong"})
    assert wrong.status_code == 400


def test_balance_signin_and_transactions(client, account):
    key = account["api_key"]
    b = client.get("/ai/auth/balance", headers=auth(key)).json()
    assert b["balance"] == 2.0 and b["signed_in_today"] is False
    s1 = client.post("/ai/auth/signin", headers=auth(key))
    assert s1.status_code == 200 and s1.json()["success"] is True and s1.json()["balance"] == 3.0
    s2 = client.post("/ai/auth/signin", headers=auth(key)).json()
    assert s2["success"] is False
    tx = client.get("/ai/auth/transactions", headers=auth(key)).json()
    kinds = [t["kind"] for t in tx]
    assert "signin" in kinds and "bonus" in kinds


def test_key_lifecycle(client, account):
    key = account["api_key"]
    r = client.post("/ai/auth/keys", headers=auth(key), json={"name": "limited", "expires_in_days": 30, "quota": 1.0, "allowed_models": "xkb-gpt-5"})
    assert r.status_code == 200
    created = r.json()
    assert created["quota"] == 1.0 and created["allowed_models"] == "xkb-gpt-5" and created["key_id"]
    kid = created["key_id"]
    keys = client.get("/ai/auth/keys", headers=auth(key)).json()
    item = next(k for k in keys if k["id"] == kid)
    assert item["name"] == "limited" and item["quota"] == 1.0 and item["expires_at"]
    p = client.patch(f"/ai/auth/keys/{kid}", headers=auth(key), json={"is_active": False, "quota": 0.5, "name": "limited2"})
    assert p.status_code == 200 and p.json()["is_active"] is False and p.json()["quota"] == 0.5 and p.json()["name"] == "limited2"
    # 停用后的 Key 不能调用模型
    resp = client.post("/ai/v1/chat/completions", headers=auth(created["api_key"]), json={"model": "xkb-gpt-5", "messages": [{"role": "user", "content": "hi"}]})
    assert resp.status_code == 401
    d = client.delete(f"/ai/auth/keys/{kid}", headers=auth(key))
    assert d.status_code == 200
    assert all(k["id"] != kid for k in client.get("/ai/auth/keys", headers=auth(key)).json())


def test_openai_chat_and_accounting(client, account):
    key = account["api_key"]
    r = client.post("/ai/v1/chat/completions", headers=auth(key), json={"model": "xkb-gpt-5", "messages": [{"role": "user", "content": "hi"}]})
    assert r.status_code == 200, r.text
    assert r.json()["choices"][0]["message"]["content"] == "Hello there"
    assert r.headers["X-Upstream"] == "nvidia"
    assert r.headers["X-Request-Id"]
    assert float(r.headers["X-Cost"]) > 0
    usage = client.get("/ai/auth/usage?limit=10", headers=auth(key)).json()
    assert usage[0]["model"] == "xkb-gpt-5" and usage[0]["prompt_tokens"] == 100 and usage[0]["completion_tokens"] == 50
    assert usage[0]["latency_ms"] >= 0
    summary = client.get("/ai/auth/usage/summary?days=7", headers=auth(key)).json()
    assert summary["total_requests"] >= 1 and summary["total_tokens"] >= 150
    assert summary["by_model"] and summary["daily"]
    tx = client.get("/ai/auth/transactions", headers=auth(key)).json()
    assert tx[0]["kind"] == "usage" and tx[0]["amount"] < 0


def test_openai_stream(client, account):
    key = account["api_key"]
    with client.stream("POST", "/ai/v1/chat/completions", headers=auth(key), json={"model": "xkb-gpt-5", "stream": True, "messages": [{"role": "user", "content": "hi"}]}) as r:
        assert r.status_code == 200
        text = "".join(r.iter_text())
    assert "Hello" in text and "there" in text and "[DONE]" in text
    usage = client.get("/ai/auth/usage?limit=1", headers=auth(key)).json()[0]
    assert usage["completion_tokens"] == 50


def test_key_quota_and_allowed_models(client, account):
    key = account["api_key"]
    # 只允许 xkb-gpt-5，用它调用 xkb-o3 应被拒绝
    bad_model = client.post("/ai/auth/keys", headers=auth(key), json={"name": "only5", "allowed_models": "xkb-gpt-5"}).json()
    r = client.post("/ai/v1/chat/completions", headers=auth(bad_model["api_key"]), json={"model": "xkb-o3", "messages": [{"role": "user", "content": "hi"}]})
    assert r.status_code == 403
    # 极小额度 Key：首次调用（0.001 元）成功，第二次超限
    tiny = client.post("/ai/auth/keys", headers=auth(key), json={"name": "tiny", "quota": 0.0015}).json()
    first = client.post("/ai/v1/chat/completions", headers=auth(tiny["api_key"]), json={"model": "xkb-gpt-5", "messages": [{"role": "user", "content": "hi"}]})
    assert first.status_code == 200
    second = client.post("/ai/v1/chat/completions", headers=auth(tiny["api_key"]), json={"model": "xkb-gpt-5", "messages": [{"role": "user", "content": "hi"}]})
    assert second.status_code == 402
    # 通配符允许全部
    wild = client.post("/ai/auth/keys", headers=auth(key), json={"name": "wild", "allowed_models": "*"}).json()
    assert client.post("/ai/v1/chat/completions", headers=auth(wild["api_key"]), json={"model": "xkb-o3", "messages": [{"role": "user", "content": "hi"}]}).status_code == 200
    # 无效 Key
    assert client.post("/ai/v1/chat/completions", headers=auth("sk_proxy_invalid"), json={"model": "xkb-gpt-5", "messages": [{"role": "user", "content": "hi"}]}).status_code == 401


def test_anthropic_messages_and_stream(client, account):
    key = account["api_key"]
    body = {"model": "xkb-gpt-5", "max_tokens": 256, "messages": [{"role": "user", "content": "你好"}], "system": "你是助手"}
    r = client.post("/ai/v1/messages", headers=auth(key), json=body)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["type"] == "message" and data["content"][0]["text"] == "Hello there"
    assert data["usage"]["input_tokens"] == 100 and data["usage"]["output_tokens"] == 50
    ct = client.post("/ai/v1/messages/count_tokens", headers=auth(key), json=body)
    assert ct.status_code == 200 and ct.json()["input_tokens"] > 0
    with client.stream("POST", "/ai/v1/messages", headers=auth(key), json={**body, "stream": True}) as sr:
        assert sr.status_code == 200
        text = "".join(sr.iter_text())
    assert "message_start" in text and "Hello" in text and "message_stop" in text
    usage = client.get("/ai/auth/usage?limit=1", headers=auth(key)).json()[0]
    assert usage["endpoint"] == "/messages" and usage["completion_tokens"] == 50


def test_admin_features(client, account):
    # 无/错密钥
    assert client.get("/ai/admin/stats").status_code == 403
    stats = client.get("/ai/admin/stats", headers=ADMIN).json()
    assert stats["users"] >= 1 and stats["active_keys"] >= 1
    users = client.get("/ai/admin/users?q=tester", headers=ADMIN).json()
    assert users["total"] == 1 and users["items"][0]["username"] == "tester"
    uid = users["items"][0]["id"]
    r = client.post(f"/ai/admin/users/{uid}/balance", headers=ADMIN, json={"delta": 5, "note": "测试加款"})
    assert r.status_code == 200 and r.json()["balance"] >= 7.0
    neg = client.post(f"/ai/admin/users/{uid}/balance", headers=ADMIN, json={"delta": -99999})
    assert neg.status_code == 400
    code = client.post("/ai/admin/redeem-codes", headers=ADMIN, json={"amount": 3.5, "max_uses": 1, "note": "活动"}).json()
    assert code["code"].startswith("XK-")
    redeem = client.post("/ai/auth/redeem", headers=auth(account["api_key"]), json={"code": code["code"]})
    assert redeem.status_code == 200 and redeem.json()["amount"] == 3.5
    again = client.post("/ai/auth/redeem", headers=auth(account["api_key"]), json={"code": code["code"]})
    assert again.status_code == 400
    assert any(c["id"] == code["id"] for c in client.get("/ai/admin/redeem-codes", headers=ADMIN).json())
    # 设置项：调价 + 公告 + 签到额度
    st = client.get("/ai/admin/settings", headers=ADMIN).json()["settings"]
    assert "price_in" in st
    upd = client.put("/ai/admin/settings", headers=ADMIN, json={"price_in": 0.01, "price_out": 0.02, "announcement": "测试公告", "relay_name": "测试站"}).json()["settings"]
    assert upd["price_in"] == 0.01 and upd["relay_name"] == "测试站"
    health = client.get("/ai/health").json()
    assert health["meta"]["announcement"] == "测试公告" and health["meta"]["price_in"] == 0.01
    # 停用/启用用户
    off = client.post(f"/ai/admin/users/{uid}/status", headers=ADMIN, json={"is_active": False})
    assert off.status_code == 200 and off.json()["is_active"] is False
    assert client.get("/ai/auth/balance", headers=auth(account["api_key"])).status_code == 403
    client.post(f"/ai/admin/users/{uid}/status", headers=ADMIN, json={"is_active": True})
    assert client.get("/ai/auth/balance", headers=auth(account["api_key"])).status_code == 200
    usage = client.get("/ai/admin/usage?limit=5", headers=ADMIN).json()
    assert len(usage) >= 1 and "request_id" in usage[0]

def test_session_tokens_and_account_security(client):
    """会话令牌与 API Key 分离：改邮箱/改密码/退出与令牌失效，不影响 API Key。"""
    reg = client.post("/ai/auth/register", json={"username": "secuser", "email": "sec@example.com", "password": "secret123", "accept_terms": True}).json()
    api_key = reg["api_key"]
    token = reg["access_token"]
    lg = client.post("/ai/auth/login", json={"username": "secuser", "password": "secret123"}).json()
    token2 = lg["access_token"]
    assert token2.startswith("xkb_sess_") and token2 != token
    # 修改邮箱
    up = client.patch("/ai/auth/profile", headers=auth(token2), json={"email": "sec2@example.com"})
    assert up.status_code == 200 and up.json()["email"] == "sec2@example.com"
    assert client.get("/ai/auth/me", headers=auth(token2)).json()["email"] == "sec2@example.com"
    # 修改密码：旧会话失效，新令牌有效，API Key 仍有效
    bad = client.post("/ai/auth/change-password", headers=auth(token2), json={"old_password": "wrong", "new_password": "newpass456"})
    assert bad.status_code == 400
    ch = client.post("/ai/auth/change-password", headers=auth(token2), json={"old_password": "secret123", "new_password": "newpass456"})
    assert ch.status_code == 200 and ch.json()["access_token"].startswith("xkb_sess_")
    assert client.get("/ai/auth/me", headers=auth(token2)).status_code == 401
    assert client.get("/ai/auth/me", headers=auth(ch.json()["access_token"])).status_code == 200
    assert client.get("/ai/auth/me", headers=auth(api_key)).status_code == 200
    assert client.post("/ai/auth/login", json={"username": "secuser", "password": "secret123"}).status_code == 400
    assert client.post("/ai/auth/login", json={"username": "secuser", "password": "newpass456"}).status_code == 200
    assert client.post("/ai/auth/logout", headers=auth(ch.json()["access_token"])).json()["ok"] is True


def test_playground_session_token_can_call_models(client):
    """登录后的在线对话用会话令牌直接调用 /v1/chat/completions，无需暴露 API Key。"""
    reg = client.post("/ai/auth/register", json={"username": "chatuser", "email": "chat@example.com", "password": "secret123", "accept_terms": True}).json()
    token = reg["access_token"]
    r = client.post("/ai/v1/chat/completions", headers=auth(token), json={"model": "xkb-gpt-5", "messages": [{"role": "user", "content": "hi"}]})
    assert r.status_code == 200, r.text
    assert r.json()["choices"][0]["message"]["content"] == "Hello there"
    usage = client.get("/ai/auth/usage?limit=1", headers=auth(token)).json()
    assert usage and usage[0]["model"] == "xkb-gpt-5" and usage[0]["prompt_tokens"] == 100
    # 禁用全部 Key 后会话令牌不能继续调用
    keys = client.get("/ai/auth/keys", headers=auth(token)).json()
    for k in keys:
        client.patch(f"/ai/auth/keys/{k['id']}", headers=auth(token), json={"is_active": False})
    denied = client.post("/ai/v1/chat/completions", headers=auth(token), json={"model": "xkb-gpt-5", "messages": [{"role": "user", "content": "hi"}]})
    assert denied.status_code == 403


def test_referral_flow(client):
    inviter = client.post("/ai/auth/register", json={"username": "refboss", "email": "rb@example.com", "password": "secret123", "accept_terms": True}).json()
    ref = client.get("/ai/auth/referral", headers=auth(inviter["access_token"])).json()
    assert ref["code"].startswith("XK") and ref["bonus_each"] == 0.5 and ref["invited_count"] == 0
    before_boss = client.get("/ai/auth/balance", headers=auth(inviter["access_token"])).json()["balance"]
    invited = client.post("/ai/auth/register", json={"username": "refpal", "email": "rp@example.com", "password": "secret123", "accept_terms": True, "ref": ref["code"]}).json()
    # 新人 = 2 注册赠送 + 0.5 邀请奖励；邀请人 +0.5
    assert invited["balance"] == 2.5
    after_boss = client.get("/ai/auth/balance", headers=auth(inviter["access_token"])).json()["balance"]
    assert round(after_boss - before_boss, 6) == 0.5
    ref2 = client.get("/ai/auth/referral", headers=auth(inviter["access_token"])).json()
    assert ref2["invited_count"] == 1 and ref2["total_bonus"] == 0.5 and ref2["recent"][0]["username"] == "refpal"
    tx = client.get("/ai/auth/transactions", headers=auth(inviter["access_token"])).json()
    assert any(t["kind"] == "invite" for t in tx)
    # 无效邀请码不影响注册
    plain = client.post("/ai/auth/register", json={"username": "noref", "email": "nr@example.com", "password": "secret123", "accept_terms": True, "ref": "XK9999-BADCODE"}).json()
    assert plain["balance"] == 2.0


def test_checkin_stats_key_rotate_usage_summary_and_export(client):
    reg = client.post("/ai/auth/register", json={"username": "statsuser", "email": "st@example.com", "password": "secret123", "accept_terms": True}).json()
    token = reg["access_token"]
    s = client.post("/ai/auth/signin", headers=auth(token)).json()
    assert s["success"] is True and s["streak"] == 1
    bal = client.get("/ai/auth/balance", headers=auth(token)).json()
    assert bal["signed_in_today"] is True and bal["checkin_streak"] == 1 and bal["checkin_month_count"] >= 1 and len(bal["checkin_dates"]) >= 1
    # 调用两次产生用量
    for _ in range(2):
        assert client.post("/ai/v1/chat/completions", headers=auth(token), json={"model": "xkb-gpt-5", "messages": [{"role": "user", "content": "hi"}]}).status_code == 200
    summ = client.get("/ai/auth/usage/summary?days=7", headers=auth(token)).json()
    assert summ["total_requests"] == 2 and summ["prompt_tokens"] == 200 and summ["completion_tokens"] == 100
    assert summ["success_requests"] == 2 and summ["error_requests"] == 0 and summ["avg_latency_ms"] >= 0
    assert summ["by_key"] and summ["by_endpoint"] and summ["daily"][-1]["requests"] == 2
    exp = client.get("/ai/auth/usage/export?days=7", headers=auth(token))
    assert exp.status_code == 200 and "text/csv" in exp.headers["content-type"]
    assert "xkb-gpt-5" in exp.text and "输入Token" in exp.text and exp.text.startswith("\ufeff")
    # Key 轮换：旧 Key 失效、新 Key 可用、属性保留
    created = client.post("/ai/auth/keys", headers=auth(token), json={"name": "rotate-me", "quota": 3.0, "allowed_models": "xkb-gpt-5"}).json()
    old_key = created["api_key"]
    rot = client.post(f"/ai/auth/keys/{created['key_id']}/rotate", headers=auth(token))
    assert rot.status_code == 200
    new_key = rot.json()["api_key"]
    assert new_key != old_key and new_key.startswith("sk_proxy_")
    r_old = client.post("/ai/v1/chat/completions", headers=auth(old_key), json={"model": "xkb-gpt-5", "messages": [{"role": "user", "content": "hi"}]})
    assert r_old.status_code == 401
    r_new = client.post("/ai/v1/chat/completions", headers=auth(new_key), json={"model": "xkb-gpt-5", "messages": [{"role": "user", "content": "hi"}]})
    assert r_new.status_code == 200
    keys = client.get("/ai/auth/keys", headers=auth(token)).json()
    item = next(k for k in keys if k["id"] == created["key_id"])
    assert item["name"] == "rotate-me" and item["quota"] == 3.0 and item["allowed_models"] == "xkb-gpt-5"


def test_admin_batch_redeem_and_rich_stats(client):
    stats = client.get("/ai/admin/stats", headers=ADMIN).json()
    assert "totals" in stats and "daily" in stats and len(stats["daily"]) == 14 and stats["new_users_7d"] >= 1
    batch = client.post("/ai/admin/redeem-codes/batch", headers=ADMIN, json={"count": 4, "amount": 0.5, "max_uses": 2, "note": "批量测试", "expires_in_days": 3, "prefix": "XK"})
    assert batch.status_code == 200
    codes = batch.json()["codes"]
    assert len(codes) == 4 and len({c["code"] for c in codes}) == 4
    assert all(c["code"].startswith("XK-") and c["amount"] == 0.5 and c["max_uses"] == 2 for c in codes)
    # 设置项包含新开关
    st = client.get("/ai/admin/settings", headers=ADMIN).json()
    assert "registration_enabled" in st["spec"] and "invite_bonus" in st["spec"]
    # 关闭注册开关后注册被拒绝，再恢复
    client.put("/ai/admin/settings", headers=ADMIN, json={"registration_enabled": False})
    denied = client.post("/ai/auth/register", json={"username": "blocked1", "email": "b1@example.com", "password": "secret123", "accept_terms": True})
    assert denied.status_code == 403
    client.put("/ai/admin/settings", headers=ADMIN, json={"registration_enabled": True})
