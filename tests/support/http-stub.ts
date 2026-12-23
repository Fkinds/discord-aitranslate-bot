import * as http from 'node:http';
import type { AddressInfo } from 'node:net';

export interface RecordedRequest {
  readonly method: string;
  /** The path and query, such as "/v1beta/models/m:generateContent". */
  readonly url: string;
  readonly headers: http.IncomingHttpHeaders;
  readonly body: string;
}

export interface StubResponse {
  readonly status: number;
  /** Sent as it is when it is bytes, and as JSON otherwise. */
  readonly body: unknown;
  /** How long to hold the response back. */
  readonly delayMs?: number;
  /** Close the connection instead of answering, as a server that went away does. */
  readonly hangUp?: boolean;
  /** Send this many bytes of the body, as bytes, then close the connection, as a download cut off is. */
  readonly cutAfter?: number;
  /**
   * Answer a request for the bytes from N on (Range: bytes=N-, with N within
   * the body) with 206 and those bytes, as a server that serves ranges does.
   */
  readonly ranges?: boolean;
  /** Headers to send besides the content type, such as Content-Range. */
  readonly headers?: Readonly<Record<string, string>>;
}

/**
 * An HTTP server on 127.0.0.1 for medium tests: it answers each request with
 * the next response it was given, and records the requests. With no response
 * left, it answers 500, so that a test sees the extra request fail.
 */
export class HttpStub {
  readonly requests: RecordedRequest[] = [];
  private readonly responses: StubResponse[] = [];

  private constructor(private readonly server: http.Server) {}

  static async start(): Promise<HttpStub> {
    const stub: HttpStub = new HttpStub(http.createServer((req, res) => stub.answer(req, res)));
    await new Promise<void>((resolve) => stub.server.listen(0, '127.0.0.1', resolve));
    return stub;
  }

  /** Where the server listens, such as "http://127.0.0.1:50123", without a trailing slash. */
  get url(): string {
    const { port } = this.server.address() as AddressInfo;
    return `http://127.0.0.1:${port}`;
  }

  respond(...responses: StubResponse[]): void {
    this.responses.push(...responses);
  }

  async stop(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise<void>((resolve, reject) => this.server.close((error) => (error ? reject(error) : resolve())));
  }

  private answer(req: http.IncomingMessage, res: http.ServerResponse): void {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      this.requests.push({
        method: req.method ?? '',
        url: req.url ?? '',
        headers: req.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      });
      const response = this.responses.shift() ?? { status: 500, body: { error: 'HttpStub has no response left' } };
      const send = () => {
        if (res.destroyed) return;
        if (response.hangUp) {
          res.socket?.destroy();
          return;
        }
        const from = Number(/^bytes=(\d+)-$/.exec(req.headers.range ?? '')?.[1] ?? Number.NaN);
        if (response.body instanceof Uint8Array && response.ranges && from < response.body.length) {
          res.writeHead(206, {
            ...response.headers,
            'content-type': 'application/octet-stream',
            'content-range': `bytes ${from}-${response.body.length - 1}/${response.body.length}`,
          });
          res.end(response.body.subarray(from));
        } else if (response.body instanceof Uint8Array && response.cutAfter !== undefined) {
          res.writeHead(response.status, {
            ...response.headers,
            'content-type': 'application/octet-stream',
            'content-length': response.body.length,
          });
          res.write(response.body.subarray(0, response.cutAfter), () => res.socket?.destroy());
        } else if (response.body instanceof Uint8Array) {
          res.writeHead(response.status, { ...response.headers, 'content-type': 'application/octet-stream' });
          res.end(response.body);
        } else {
          res.writeHead(response.status, { ...response.headers, 'content-type': 'application/json' });
          res.end(JSON.stringify(response.body));
        }
      };
      if (response.delayMs) setTimeout(send, response.delayMs).unref();
      else send();
    });
  }
}
