# Automated Documentation Sync Tool

A TypeScript/Node.js tool that automates documentation synchronization between GitHub repositories and Confluence, using a fact-based validation approach to ensure accuracy.

## 🎯 What It Does

1. **Reads** Confluence template pages to define documentation structure
2. **Scans** GitHub repositories for technical facts (dependencies, configurations)
3. **Extracts** facts using static analysis + LLM-based extraction
4. **Validates** facts against historical data to detect regressions
5. **Reviews** changes via GitHub PR (human approval required)
6. **Publishes** verified documentation back to Confluence

## 🏗️ Architecture

The tool follows an 8-stage pipeline coordinated by a state machine-based orchestrator:

```
Trigger → Template Ingestion → Repository Scan → Fact Extraction → 
Fact Validation → Human Review → Section Merge → Integrity Check → Publish
```

### Key Design Principles

- **Strict Fact Mode**: Never invent information - mark unknowns as "Not Found"
- **Human-in-the-Loop**: All documentation changes require PR approval
- **Durable State**: SQLite-backed persistence survives process restarts
- **Fail-Fast**: Prefer aborting over partial/incorrect publishes

See [docs/architecture.md](docs/architecture.md) for complete architecture details.

## 📋 Requirements

- Node.js 20+ with TypeScript
- GitHub personal access token (repo read access)
- Confluence API bearer token (read/write pages)
- SQLite3 (bundled via node-sqlite3-wasm)

## 🚀 Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment

Create a `.env` file or export environment variables:

```bash
# Required
export GH_TOKEN="ghp_your_github_token"
export CONFLUENCE_TOKEN="your_confluence_bearer_token"
export CONFLUENCE_BASE_URL="https://your-org.atlassian.net/wiki"
export TARGET_REPO="owner/repo"
export TEMPLATE_PAGE_ID="123456789"
export TARGET_PAGE_ID="987654321"

# Optional
export TARGET_BRANCH="main"              # Default: main
export CRON_SCHEDULE="0 2 * * *"         # Default: 2 AM daily
export DB_PATH="./data/runs.sqlite"      # Default: ./data/runs.sqlite
```

### 3. Build and Run

```bash
# Build TypeScript
npm run build

# Start the pipeline service
npm start
```

The service will:
- Resume any incomplete runs from previous execution
- Start the scheduler (default: runs daily at 2 AM)
- Wait for scheduled triggers or webhooks

### 4. Development Mode

```bash
# Auto-rebuild and restart on file changes
npm run dev
```

## 📚 Documentation

- **[Requirements](docs/requirements.md)**: Functional and non-functional requirements
- **[Architecture](docs/architecture.md)**: Component diagram, data flow, technology choices
- **[Design Review](docs/design-review.md)**: Architecture trade-offs and decisions
- **[Implementation Plan](docs/impl-plan.md)**: Task breakdown with dependencies
- **[Agent Execution Guide](docs/agent-execution-guide.md)**: How to use the orchestrator

## 🤖 SDLC Agent Workflow

This project uses an **8-stage Agentic SDLC** workflow for development:

### Two Types of Orchestration

1. **Runtime Pipeline** (`src/orchestrator.ts`): Automates documentation sync
   - Runs the tool's core functionality
   - State machine: `in_progress → pending_review → completed/failed`

2. **SDLC Agent Workflow** (`.github/agents/`): Coordinates development
   - Coordinates requirements → architecture → implementation → release
   - Agents: requirements-analyst, architect, planner, implementer, etc.

### Using the Interactive Orchestrator

```bash
# Start interactive SDLC workflow
npm run orchestrate
```

This launches an interactive CLI that:
- Guides you through the 8 SDLC stages
- Generates GitHub Copilot agent commands
- Tracks progress in `.vscode/orchestrator-state.json`
- Allows resuming interrupted workflows

### Manual Agent Invocation

In **GitHub Copilot Chat**:

```
@orchestrator I need to add support for Maven pom.xml parsing
```

The orchestrator will coordinate the workflow:
1. Determine which stages need updating (requirements, architecture, etc.)
2. Suggest which agents to invoke next
3. Validate stage dependencies are met
4. Ensure quality gates (tests, reviews) are passed

See [docs/agent-execution-guide.md](docs/agent-execution-guide.md) for complete details.

## 🧪 Testing

```bash
# Run all tests
npm test

# Run tests with coverage
npm test -- --coverage

# Run specific test file
npm test -- orchestrator.test.ts
```

Test coverage includes:
- Unit tests for all components (`tests/*.test.ts`)
- End-to-end pipeline test (`tests/pipeline.e2e.test.ts`)
- State machine transition tests (`tests/orchestrator.test.ts`)

## 🛠️ Development

### Project Structure

```
.
├── .github/
│   ├── agents/              # SDLC agent definitions
│   ├── prompts/             # Agent prompt templates
│   ├── instructions/        # Coding conventions
│   └── skills/              # Reusable agent skills
├── docs/                    # Architecture and requirements
├── src/                     # TypeScript source code
│   ├── main.ts             # Application entry point (NEW)
│   ├── orchestrator.ts     # Pipeline state machine
│   ├── config.ts           # Environment configuration
│   ├── runStateStore.ts    # Durable run state (SQLite)
│   ├── factHistoryStore.ts # Fact versioning
│   ├── scheduler.ts        # Cron trigger
│   ├── webhookReceiver.ts  # Webhook handler
│   └── ...                 # Other pipeline components
├── tests/                   # Jest tests
└── scripts/
    └── orchestrate-agents.js  # Interactive SDLC CLI (NEW)
```

### Adding a New Feature

1. **Use the orchestrator**:
   ```bash
   npm run orchestrate
   ```

2. **Follow the 8-stage workflow**:
   - Stage 1: Requirements analysis
   - Stage 2: Architecture design
   - Stage 3: Design review
   - Stage 4: Implementation planning
   - Stage 5: Code implementation
   - Stage 6: Code review
   - Stage 7: Verification (testing)
   - Stage 8: Release preparation

3. **Quality gates enforced**:
   - ✅ Every code change has tests
   - ✅ TypeScript compilation passes (`npm run build`)
   - ✅ Linting passes (`npm run lint`)
   - ✅ Tests pass (`npm test`)
   - ✅ Human review before merge

### Coding Standards

- **Language**: TypeScript (strict mode)
- **Style**: Enforced by ESLint (see `eslint.config.js`)
- **Testing**: Jest with ts-jest
- **Documentation**: Inline comments for complex logic
- **Error Handling**: Classify errors (auth, rate limit, transient, permanent)

## 🔒 Security

### Secrets Management

- ✅ Tokens read from environment variables only
- ✅ Never logged or included in outputs
- ✅ Process restart required for token rotation
- ✅ 401 errors trigger alerts, not retries

### API Error Handling

| Error Type | HTTP Code | Action |
|------------|-----------|--------|
| Auth failure | 401 | Fail-fast, alert via notifier |
| Not found | 404 | Fail-fast (permanent error) |
| Rate limit | 429 | Retry with exponential backoff |
| Server error | 5xx | Retry with backoff (transient) |

## 📊 Monitoring

### Run State Tracking

Query the SQLite database directly:

```bash
sqlite3 data/runs.sqlite
```

```sql
-- Check current runs
SELECT id, status, createdAt, data FROM runs WHERE status != 'completed';

-- View run history
SELECT id, status, createdAt, updatedAt FROM runs ORDER BY createdAt DESC LIMIT 10;
```

### Logging

All stages log to console with structured format:

```
[run-1234567890] Starting pipeline run (triggered by: scheduler)
[run-1234567890] Stage 1: Template Ingestion
[run-1234567890] Template ingested: 5 sections
...
```

## 🐛 Troubleshooting

### Run stuck in `pending_review`

**Cause**: PR not merged or webhook not received

**Solution**: Manually transition after verifying PR is merged:

```bash
sqlite3 data/runs.sqlite
```

```sql
UPDATE runs SET status='in_progress', data=json_set(data, '$.stage', 'post_review') 
WHERE id='run-1234567890';
```

Then restart the service.

### Webhook not triggering

**Cause**: Signature verification failing or webhook not configured

**Solution**: 
1. Verify `WEBHOOK_SECRET` environment variable matches GitHub webhook secret
2. Check webhook delivery logs in GitHub settings
3. Test locally with curl:

```bash
curl -X POST http://localhost:3000/webhook/pr-merge \
  -H "Content-Type: application/json" \
  -d '{"action":"closed","pull_request":{"merged":true}}'
```

### Tests failing after dependency update

**Cause**: Type changes or breaking API changes

**Solution**:
1. Run tests: `npm test`
2. Fix type errors in src/
3. Update mocks in tests/ if API changed
4. Commit with descriptive message

## 🚢 Deployment

### Docker (Recommended)

```dockerfile
FROM node:20-alpine

WORKDIR /app

# Install dependencies
COPY package*.json ./
RUN npm ci --production

# Copy source
COPY . .

# Build TypeScript
RUN npm run build

# Create data directory
RUN mkdir -p /app/data

# Set environment
ENV NODE_ENV=production

# Run application
CMD ["node", "dist/main.js"]
```

Build and run:

```bash
docker build -t doc-sync-tool .

docker run -d \
  -e GH_TOKEN=$GH_TOKEN \
  -e CONFLUENCE_TOKEN=$CONFLUENCE_TOKEN \
  -e CONFLUENCE_BASE_URL=https://your-org.atlassian.net/wiki \
  -e TARGET_REPO=owner/repo \
  -e TEMPLATE_PAGE_ID=123456789 \
  -e TARGET_PAGE_ID=987654321 \
  -v $(pwd)/data:/app/data \
  --name doc-sync \
  doc-sync-tool
```

### Kubernetes

See example manifests in `deploy/k8s/` (to be created).

### Manual Deployment

```bash
# On server
git clone <repo-url>
cd sdlc-github-copilot
npm install
npm run build

# Create systemd service
sudo nano /etc/systemd/system/doc-sync.service
```

```ini
[Unit]
Description=Automated Documentation Sync Tool
After=network.target

[Service]
Type=simple
User=docsyncer
WorkingDirectory=/opt/doc-sync
EnvironmentFile=/opt/doc-sync/.env
ExecStart=/usr/bin/node /opt/doc-sync/dist/main.js
Restart=on-failure
RestartSec=10

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable doc-sync
sudo systemctl start doc-sync
sudo systemctl status doc-sync
```

## 📝 License

ISC

## 🤝 Contributing

1. Use `npm run orchestrate` to coordinate changes
2. Follow the 8-stage SDLC workflow
3. Ensure all tests pass before committing
4. Adhere to Strict Fact Mode (see `.github/copilot-instructions.md`)
5. Every code change needs a test

## 📞 Support

- **Documentation**: See `docs/` directory
- **Issues**: Open a GitHub issue
- **Architecture Questions**: Review `docs/architecture.md`
- **Agent Workflow Help**: Read `docs/agent-execution-guide.md`

---

**Status**: ✅ All 24 planned tasks complete | 🚀 Ready for deployment
