"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.WebhookServer = void 0;
const http_1 = __importDefault(require("http"));
const webhookReceiver_1 = require("./webhookReceiver");
// HTTP server that receives GitHub webhook events and routes PR-merge events
// to PrMergeResumeHandler, then fires the publish continuation (task 8 + 18).
class WebhookServer {
    secret;
    resumeHandler;
    onResumed;
    httpServer;
    constructor(secret, resumeHandler, onResumed) {
        this.secret = secret;
        this.resumeHandler = resumeHandler;
        this.onResumed = onResumed;
        this.httpServer = http_1.default.createServer((req, res) => {
            void this.handle(req, res);
        });
    }
    async handle(req, res) {
        if (req.method !== 'POST') {
            res.writeHead(405).end();
            return;
        }
        const chunks = [];
        for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        const body = Buffer.concat(chunks).toString('utf8');
        const sigHeader = req.headers['x-hub-signature-256'];
        if (!(0, webhookReceiver_1.verifyWebhookSignature)(body, sigHeader, this.secret)) {
            res.writeHead(401).end('Invalid signature');
            return;
        }
        let payload;
        try {
            payload = JSON.parse(body);
        }
        catch {
            res.writeHead(400).end('Invalid JSON');
            return;
        }
        const result = this.resumeHandler.handle(payload);
        if (result.resumed && result.runId) {
            res.writeHead(202).end('Accepted');
            this.onResumed(result.runId).catch((err) => {
                console.error(`[WebhookServer] Publish failed for run ${result.runId}:`, err);
            });
        }
        else {
            res.writeHead(200).end(result.reason ?? 'Ignored');
        }
    }
    // Returns the actual bound port (useful when port 0 is passed for auto-assign).
    start(port) {
        return new Promise((resolve) => {
            this.httpServer.listen(port, () => {
                const addr = this.httpServer.address();
                resolve(addr.port);
            });
        });
    }
    stop() {
        return new Promise((resolve, reject) => {
            this.httpServer.close((err) => (err ? reject(err) : resolve()));
        });
    }
}
exports.WebhookServer = WebhookServer;
//# sourceMappingURL=webhookServer.js.map