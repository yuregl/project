export class UpstreamError extends Error {
  constructor(
    readonly service: string,
    message: string,
    readonly statusCode?: number,
  ) {
    super(message);
    this.name = 'UpstreamError';
  }
}
