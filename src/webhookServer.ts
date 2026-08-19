import http from 'http';
import { verifyWebhookSignature } from './webhookReceiver';
import { PrMergeResumeHandler, PullRequestMergedPayload } from './prMergeResumeHandler';

export type ResumeCallback = (runId: string) => Promise<void>;

// HTTP server that receives GitHub webhook events and routes PR-merge events
// to PrMergeResumeHandler, then fires the publish continuation (task 8 + 18).
export class WebhookServer {
  private readonly httpServer: http.Server;

  constructor(
    private readonly secret: string,
    private readonly resumeHandler: PrMergeResumeHandler,
    private readonly onResumed: ResumeCallback,
  ) {
    this.httpServer = http.createServer((req, res) => {
      void this.handle(req, res);
    });
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    if (req.method !== 'POST') {
      res.writeHead(405).end();
      return;
    }

    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string));
    }
    const body = Buffer.concat(chunks).toString('utf8');
    const sigHeader = req.headers['x-hub-signature-256'] as string | undefined;

    if (!verifyWebhookSignature(body, sigHeader, this.secret)) {
      res.writeHead(401).end('Invalid signature');
      return;
    }

    let payload: unknown;
    try {
      payload = JSON.parse(body);
    } catch {
      res.writeHead(400).end('Invalid JSON');
      return;
    }

    const result = this.resumeHandler.handle(payload as PullRequestMergedPayload);
    if (result.resumed && result.runId) {
      res.writeHead(202).end('Accepted');
      this.onResumed(result.runId).catch((err: unknown) => {
        console.error(`[WebhookServer] Publish failed for run ${result.runId}:`, err);
      });
    } else {
      res.writeHead(200).end(result.reason ?? 'Ignored');
    }
  }

  // Returns the actual bound port (useful when port 0 is passed for auto-assign).
  start(port: number): Promise<number> {
    return new Promise((resolve) => {
      this.httpServer.listen(port, () => {
        const addr = this.httpServer.address() as { port: number };
        resolve(addr.port);
      });
    });
  }

  stop(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.httpServer.close((err) => (err ? reject(err) : resolve()));
    });
  }
}
