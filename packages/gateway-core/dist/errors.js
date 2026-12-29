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
//# sourceMappingURL=errors.js.map