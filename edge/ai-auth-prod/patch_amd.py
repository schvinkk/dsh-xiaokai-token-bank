#!/usr/bin/env python3
"""给线上 Supabase edge 函数 ai-auth 打 AMD 上游补丁。

背景：线上中转后端是 Supabase edge 函数（ai-auth v7），不是仓库里的 FastAPI。
v7 的源码与仓库 edge/llm-proxy/index.ts 不是同一份线（v7 有 /node/*、/auth/redeem、
community 路由），所以不能直接覆盖部署，只能对线上源码做增量补丁。

用法（需要 Supabase 访问令牌 sbp_...，Dashboard → Account → Access Tokens）：
  SUPABASE_ACCESS_TOKEN=sbp_xxx python edge/ai-auth-prod/patch_amd.py --deploy
  SUPABASE_ACCESS_TOKEN=sbp_xxx python edge/ai-auth-prod/patch_amd.py --out /tmp/ai-auth-amd.ts   # 只生成不部署

补丁内容：
  1. 新增 AMD Token Factory 上游（env: AMD_API_KEY，白名单 11 个实测可用模型）
  2. upstreamForModel / upstreamChat 支持 amd 路由
  3. /v1/models 输出 AMD 模型（owned_by: amd）
  4. NVIDIA 目录可选筛选：env NVIDIA_ALLOWLIST（逗号分隔，* 通配），不配则全量
"""
import argparse
import json
import os
import sys
import urllib.request

PROJECT_REF = "kcbnsjcrhnekkltdxuhi"
FUNC_SLUG = "ai-auth"
API = f"https://api.supabase.com/v1/projects/{PROJECT_REF}/functions/{FUNC_SLUG}"

AMD_MODELS = [
    "DeepSeek-V4.1-Flash", "DeepSeek-V4-Flash", "GLM-5.3-Flash", "Hy4-flash",
    "MiMo-V2.6-Flash", "MiniCPM5-2B", "MiniCPM-V-4.7-1B", "MiniCPM-V-4.7-35B-A3B",
    "Qwen3.8-27B", "Qwen3.8-Flash-Next", "Qwen4-35B-A3B",
]


def fetch_live_source(token: str) -> str:
    req = urllib.request.Request(API, headers={"Authorization": "Bearer " + token})
    with urllib.request.urlopen(req, timeout=30) as r:
        body = json.loads(r.read())
    files = body.get("files") or body.get("body") or []
    for f in files:
        if f.get("name") == "index.ts":
            return f["content"]
    raise SystemExit("未在函数返回里找到 index.ts，响应结构可能变了")


def patch(src: str) -> str:
    def sub(anchor: str, repl: str, label: str) -> str:
        n = src.count(anchor)
        if n != 1:
            raise SystemExit(f"[{label}] 锚点匹配 {n} 次（应为 1），线上源码可能已变，停止打补丁")
        return src.replace(anchor, repl, 1)

    # 1) AMD 常量：挂在 DSH_MODELS 之后
    src = sub(
        'const DSH_MODELS = ["deepseek-account/deepseek-chat","deepseek-account/deepseek-reasoner"];',
        'const DSH_MODELS = ["deepseek-account/deepseek-chat","deepseek-account/deepseek-reasoner"];\n'
        'const AMD_BASE = "https://developer.amd.com.cn/radeon/api/v1";\n'
        'const AMD_KEY = Deno.env.get("AMD_API_KEY") || "";\n'
        f'const AMD_MODELS = {json.dumps(AMD_MODELS)};\n'
        'const NVIDIA_ALLOWLIST = (Deno.env.get("NVIDIA_ALLOWLIST") || "").split(",").map((s) => s.trim()).filter(Boolean);',
        "AMD 常量",
    )

    # 2) 模型路由：AMD 白名单优先于 nvidia
    src = sub(
        'function upstreamForModel(model: string) { return model.startsWith("deepseek-account/") ? "dsh" : "nvidia"; }',
        'function upstreamForModel(model: string) { if (AMD_MODELS.includes(model)) return "amd"; '
        'return model.startsWith("deepseek-account/") ? "dsh" : "nvidia"; }',
        "模型路由",
    )

    # 3) 上游调用：支持 amd 的 base/key
    src = sub(
        'const base = up === "dsh" ? DSH_BASE : NVIDIA_BASE, key = up === "dsh" ? DSH_KEY : NVIDIA_KEY;',
        'const base = up === "dsh" ? DSH_BASE : up === "amd" ? AMD_BASE : NVIDIA_BASE, '
        'key = up === "dsh" ? DSH_KEY : up === "amd" ? AMD_KEY : NVIDIA_KEY;',
        "上游调用",
    )

    # 4) /v1/models：追加 AMD 白名单模型
    src = sub(
        'for (const m of DSH_MODELS) data.push({ id: m, object: "model", owned_by: "dsh" });',
        'for (const m of DSH_MODELS) data.push({ id: m, object: "model", owned_by: "dsh" });\n'
        '  if (AMD_KEY) for (const m of AMD_MODELS) if (!data.some((x: any) => x.id === m)) '
        'data.push({ id: m, object: "model", owned_by: "amd" });',
        "/v1/models 输出",
    )

    # 5) NVIDIA 目录可选筛选（只影响展示，不影响已配别名；支持精确、前缀*、*后缀）
    old5 = 'const ids = (d.data || []).map((m: any) => String(m.id)).filter(Boolean);'
    new5 = ('let ids = (d.data || []).map((m: any) => String(m.id)).filter(Boolean);\n'
            '    if (NVIDIA_ALLOWLIST.length) { ids = ids.filter((id: string) => '
            'NVIDIA_ALLOWLIST.some((p) => p.endsWith("*") ? id.startsWith(p.slice(0, -1)) '
            ': p.startsWith("*") ? id.endsWith(p.slice(1)) : id === p)); }')
    src = sub(old5, new5, "NVIDIA 筛选")

    # 6) 故障转移顺序：primary 为 amd 时先走 amd（v7 原本只写死 nvidia/dsh）
    old_order = 'const order = primary === "dsh" ? ["dsh", "nvidia"] : ["nvidia", "dsh"];'
    new_order = 'const order = primary === "amd" ? ["amd", "nvidia", "dsh"] : primary === "dsh" ? ["dsh", "nvidia"] : ["nvidia", "dsh"];'
    if old_order in src:
        src = src.replace(old_order, new_order, 1)
    elif 'primary === "amd" ? ["amd"' not in src:
        raise SystemExit("[故障转移顺序] 锚点未找到，线上源码可能已变，停止打补丁")

    return src


def deploy(token: str, src: str) -> None:
    body = json.dumps({"slug": FUNC_SLUG, "name": FUNC_SLUG, "verify_jwt": False,
                       "files": [{"name": "index.ts", "content": src}]}).encode()
    req = urllib.request.Request(API, data=body, method="PUT",
                                 headers={"Authorization": "Bearer " + token,
                                          "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        print("deploy:", r.status, r.read()[:300].decode("utf-8", "ignore"))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", help="把打完补丁的源码写到这个文件")
    ap.add_argument("--deploy", action="store_true", help="部署到线上（会覆盖 ai-auth）")
    ap.add_argument("--src", help="离线源码文件（不给则从线上拉取）")
    a = ap.parse_args()
    token = os.environ.get("SUPABASE_ACCESS_TOKEN", "").strip()

    if a.src:
        src = open(a.src, encoding="utf-8").read()
    else:
        if not token:
            sys.exit("需要 SUPABASE_ACCESS_TOKEN（Dashboard → Account → Access Tokens），或用 --src 离线打补丁")
        src = fetch_live_source(token)

    out = patch(src)
    if a.out:
        open(a.out, "w", encoding="utf-8").write(out)
        print("written:", a.out)
    if a.deploy:
        if not token:
            sys.exit("--deploy 需要 SUPABASE_ACCESS_TOKEN")
        deploy(token, out)


if __name__ == "__main__":
    main()
