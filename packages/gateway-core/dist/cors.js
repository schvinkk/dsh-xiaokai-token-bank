// CORS 白名单判定：只有本机来源才回显 Origin。
// onRequest 钩子与流式路由共用这一份，避免两处规则各写一遍、改一处漏一处。
const LOOPBACK_HOSTS = ["127.0.0.1", "localhost", "::1"];
export function corsOrigin(origin) {
    if (!origin)
        return "";
    try {
        const host = new URL(origin).hostname.toLowerCase().replace(/^\[|\]$/g, "");
        return LOOPBACK_HOSTS.includes(host) ? origin : "";
    }
    catch {
        return "";
    }
}
//# sourceMappingURL=cors.js.map