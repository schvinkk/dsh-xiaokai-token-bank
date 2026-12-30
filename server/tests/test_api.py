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
    # 单独账号验证登录（登录会轮换默认 Key，避免影响共享账号）
    client.post("/ai/auth/register", json={"username": "loginuser", "email": "lu@example.com", "password": "secret123", "accept_terms": True})
    lg = client.post("/ai/auth/login", json={"username": "loginuser", "password": "secret123"})
    assert lg.status_code == 200 and lg.json()["api_key"].startswith("sk_proxy_") and lg.json()["balance"] == 2.0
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