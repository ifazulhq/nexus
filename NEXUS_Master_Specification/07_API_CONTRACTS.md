# 07 — API and Application Service Contracts

## 1. General conventions

- Use typed request/response schemas.
- Validate every request server-side.
- Derive user identity from authenticated session, never trust a submitted userId.
- Resolve workspace membership server-side.
- Return consistent errors: `code`, `message`, optional `details`, `requestId`.
- Use correct HTTP semantics.
- Paginate collection endpoints.
- Use idempotency keys for retried creates/external actions.
- Apply rate limits to authentication, AI, search, uploads and automation endpoints.

## 2. Suggested route groups

### Identity and workspace
- `GET /api/me`
- `PATCH /api/me`
- `GET /api/workspaces`
- `POST /api/workspaces`
- `GET /api/workspaces/:workspaceId`
- `PATCH /api/workspaces/:workspaceId`
- `GET /api/workspaces/:workspaceId/members`
- `POST /api/workspaces/:workspaceId/invitations`

### Tasks
- `GET /api/tasks`
- `POST /api/tasks`
- `GET /api/tasks/:taskId`
- `PATCH /api/tasks/:taskId`
- `DELETE /api/tasks/:taskId`
- `POST /api/tasks/:taskId/complete`
- `POST /api/tasks/bulk`

### Goals and habits
- CRUD routes for goals, milestones and habits.
- `POST /api/habits/:habitId/entries`
- `GET /api/goals/:goalId/progress`

### Schedule
- CRUD routes for events and reminders.
- `GET /api/calendar?from=&to=&timezone=`
- `POST /api/events/:eventId/reminders`

### Finance
- CRUD routes for transactions, categories, budgets and subscriptions.
- `POST /api/finance/import/preview`
- `POST /api/finance/import/commit`
- `GET /api/finance/summary`

### Knowledge
- CRUD routes for notes and folders.
- `POST /api/documents/upload`
- `GET /api/documents/:documentId`
- `POST /api/documents/:documentId/process`
- `GET /api/search`

### Intelligence
- `POST /api/ai/conversations`
- `GET /api/ai/conversations`
- `GET /api/ai/conversations/:id`
- `POST /api/ai/conversations/:id/messages`
- `GET /api/ai/runs/:runId`
- `POST /api/ai/runs/:runId/approve`
- `POST /api/ai/runs/:runId/reject`
- `POST /api/ai/runs/:runId/cancel`

### Workflows
- CRUD routes for workflows.
- `POST /api/workflows/:id/run`
- `GET /api/workflows/:id/runs`
- `POST /api/workflow-runs/:id/cancel`

### Integrations
- `GET /api/integrations`
- `POST /api/integrations/:provider/connect`
- `GET /api/integrations/:provider/callback`
- `POST /api/integrations/:id/sync`
- `DELETE /api/integrations/:id`

### Autopilot
- `POST /api/agent/runs`
- `GET /api/agent/runs/:id`
- `POST /api/agent/runs/:id/approve`
- `POST /api/agent/runs/:id/pause`
- `POST /api/agent/runs/:id/resume`
- `POST /api/agent/runs/:id/cancel`

## 3. Standard response examples

Success:
```json
{
  "data": {},
  "meta": {
    "requestId": "server-generated-id"
  }
}
```

Error:
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please check the submitted fields.",
    "details": {},
    "requestId": "server-generated-id"
  }
}
```

Paginated:
```json
{
  "data": [],
  "meta": {
    "nextCursor": null,
    "hasMore": false
  }
}
```

## 4. Authorization contract

Every handler must:
1. Authenticate session.
2. Resolve requested workspace.
3. Check membership and role.
4. Check object belongs to workspace.
5. Check object-level permission where needed.
6. Execute domain service.
7. Record sensitive action audit event.

Never use a client-supplied workspace ID as proof of access.

## 5. Streaming AI contract

Use a streaming transport supported by the chosen Next.js/runtime configuration. Define typed events:
- `message_start`
- `text_delta`
- `tool_proposed`
- `approval_required`
- `tool_started`
- `tool_completed`
- `tool_failed`
- `message_completed`
- `stream_error`

Do not expose secret tool credentials or raw sensitive tool payloads to the client.
