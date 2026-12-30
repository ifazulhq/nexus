# 04 — Application and System Architecture

## 1. Architectural approach

Use a **modular monolith** for the main web application. Keep domain modules separated in code and enforce dependencies through service interfaces. Run background jobs in a worker process. Add a local desktop companion for operating-system-level computer control when the Autopilot phase is reached.

Do not introduce microservices prematurely.

## 2. Recommended stack

### Web
- Next.js App Router
- React
- TypeScript strict mode
- Tailwind CSS
- Radix UI or accessible headless primitives
- Motion for animation
- Lucide icons

### Data and backend
- PostgreSQL
- Prisma ORM
- Zod validation
- Auth.js or another well-maintained authentication solution
- Server-side service layer
- Redis + BullMQ for jobs when required
- S3-compatible object storage or Supabase Storage
- pgvector for embeddings when semantic retrieval is introduced

### Quality and operations
- Vitest
- React Testing Library
- Playwright
- Sentry or equivalent error monitoring
- Structured application logs
- CI pipeline
- Database migration workflow

### AI
- Provider adapter interface for Gemini and OpenAI.
- Model configuration by environment and feature.
- Tool registry with typed schemas.
- Retrieval pipeline with access-aware filtering.
- Token/cost usage metering.
- Timeout, retry and fallback strategy.

## 3. Logical layers

1. Presentation: pages, layouts, components and client interactions.
2. Application: use cases, commands, queries and orchestration.
3. Domain: entities, business rules, status transitions and calculations.
4. Infrastructure: Prisma repositories, storage, providers, queues and integrations.
5. Agent layer: planning, tool registry, approval and execution.
6. Worker layer: scheduled jobs, reminders, indexing, sync and workflow execution.

## 4. Domain modules

- identity
- workspace
- dashboard
- tasks
- goals
- habits
- calendar
- reminders
- finance
- knowledge
- documents
- search
- notifications
- intelligence
- memory
- agent-execution
- workflows
- integrations
- shopping
- travel
- household
- life-admin
- communication
- learning
- wellness
- voice
- collaboration
- create
- protect
- billing
- analytics

Each domain owns its validation, service methods, repository interfaces, API handlers and tests. Cross-domain operations use application services rather than direct access to another module's internal repository.

## 5. Data flow

Example create-task flow:
1. Client submits typed request.
2. API validates authentication and request schema.
3. Application service resolves workspace and authorization.
4. Domain validates status/date/relationships.
5. Repository persists using Prisma.
6. Activity event is recorded.
7. Notification/job is enqueued if needed.
8. API returns typed result.
9. Client updates cache and shows success.

## 6. Background jobs

Use jobs for:
- Reminder delivery.
- Recurring task/event generation where appropriate.
- Integration sync.
- Document extraction and indexing.
- OCR.
- AI summarization.
- Workflow execution.
- Price-watch checks.
- Subscription deadline checks.
- Email/notification delivery.
- Cleanup and retention tasks.

Jobs must be idempotent, observable, bounded, retryable and safe against duplicate execution.

## 7. Integration architecture

Define provider adapters behind stable internal interfaces. Store OAuth tokens encrypted server-side. Use least-privilege scopes, refresh handling, revocation, sync cursors and connection health. Never expose provider secrets to the browser.

## 8. Desktop companion architecture

The web application communicates with a local companion through an authenticated, explicitly paired channel. The companion runs with the user's OS permissions and must:
- Require installation and user pairing.
- Display a visible running/paused state.
- Enforce user-approved scopes.
- Restrict filesystem roots where possible.
- Require approval for high-impact actions.
- Support stop/pause and revoke.
- Send structured action logs to NEXUS.
- Never silently persist credentials or capture unrelated screen content.

The desktop companion is a later release, not a hidden browser capability.
