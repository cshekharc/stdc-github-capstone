import http from 'http';
import { createHmac } from 'crypto';
import { WebhookServer } from '../src/webhookServer';
import { PrMergeResumeHandler } from '../src/prMergeResumeHandler';
import { PipelineOrchestrator } from '../src/orchestrator';

const SECRET = 'test-secret';

function sign(body: string): string {
  return 'sha256=' + createHmac('sha256', SECRET).update(body).digest('hex');
}

function makeRequest(
  port: number,
  method: string,
  body: string,
  sigHeader?: string,
): Promise<{ statusCode: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: '127.0.0.1', port, path: '/', method },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () =>
          resolve({ statusCode: res.statusCode ?? 0, body: Buffer.concat(chunks).toString() }),
        );
      },
    );
    req.on('error', reject);
    if (sigHeader !== undefined) req.setHeader('x-hub-signature-256', sigHeader);
    req.end(body);
  });
}

describe('WebhookServer', () => {
  let server: WebhookServer;
  let port: number;
  let onResumed: jest.Mock;
  let orchestratorTransition: jest.Mock;

  const docSyncPayload = (runId: string) =>
    JSON.stringify({
      action: 'closed',
      pull_request: { merged: true, head: { ref: `doc-sync/${runId}` } },
    });

  const ignoredPayload = JSON.stringify({
    action: 'closed',
    pull_request: { merged: false, head: { ref: 'some-other-branch' } },
  });

  beforeEach(async () => {
    orchestratorTransition = jest.fn();
    const orchestrator = { transition: orchestratorTransition } as unknown as PipelineOrchestrator;
    const resumeHandler = new PrMergeResumeHandler(orchestrator);
    onResumed = jest.fn().mockResolvedValue(undefined);
    server = new WebhookServer(SECRET, resumeHandler, onResumed);
    port = await server.start(0);
  });

  afterEach(async () => {
    await server.stop();
  });

  it('returns 405 for non-POST requests', async () => {
    const res = await makeRequest(port, 'GET', '');
    expect(res.statusCode).toBe(405);
  });

  it('returns 401 when signature is missing', async () => {
    const body = docSyncPayload('run-1');
    const res = await makeRequest(port, 'POST', body);
    expect(res.statusCode).toBe(401);
  });

  it('returns 401 when signature is invalid', async () => {
    const body = docSyncPayload('run-1');
    const res = await makeRequest(port, 'POST', body, 'sha256=badhash');
    expect(res.statusCode).toBe(401);
  });

  it('returns 200 and does not call onResumed for a non-doc-sync merge', async () => {
    const body = ignoredPayload;
    const res = await makeRequest(port, 'POST', body, sign(body));
    expect(res.statusCode).toBe(200);
    expect(onResumed).not.toHaveBeenCalled();
  });

  it('returns 202, transitions run, and calls onResumed for a doc-sync PR merge', async () => {
    const runId = 'abc-123';
    const body = docSyncPayload(runId);
    const res = await makeRequest(port, 'POST', body, sign(body));
    expect(res.statusCode).toBe(202);
    expect(orchestratorTransition).toHaveBeenCalledWith(runId, 'in_progress');
    // onResumed is fired async — wait one tick
    await new Promise((r) => setImmediate(r));
    expect(onResumed).toHaveBeenCalledWith(runId);
  });
});
