export class GatewayError extends Error {
  constructor(message: string, public readonly statusCode = 500, public readonly code = "gateway_error") {
    super(message);
    this.name = "GatewayError";
  }
}
