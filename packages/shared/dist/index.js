export class GatewayError extends Error {
    statusCode;
    code;
    constructor(message, statusCode = 500, code = "gateway_error") {
        super(message);
        this.statusCode = statusCode;
        this.code = code;
        this.name = "GatewayError";
    }
}
export function toText(content) {
    if (typeof content === "string")
        return content;
    if (!content)
        return "";
    return content.filter((part) => part.type === "text").map(part => part.text).join("");
}
//# sourceMappingURL=index.js.map