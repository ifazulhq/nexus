# 08 — NEXUS Intelligence: AI, Memory, Retrieval and Orchestration

## 1. Purpose

NEXUS Intelligence is the shared reasoning and interaction layer across modules. It must not be implemented as a single giant prompt with unrestricted database access.

## 2. Components

1. Conversation manager.
2. Provider adapter.
3. Intent classifier/router.
4. Context retrieval service.
5. Memory service.
6. Planning engine.
7. Typed tool registry.
8. Permission and risk evaluator.
9. Approval manager.
10. Tool execution engine.
11. Result verifier.
12. Usage and observability service.

## 3. Provider abstraction

Define a provider-neutral interface for:
- Text generation.
- Streaming.
- Tool/function calling.
- Embeddings.
- Optional multimodal input.
- Token usage.
- Model capability metadata.

Support Gemini and OpenAI through separate adapters. Select models via server-side configuration. Never hard-code one vendor into domain logic. Handle provider outages and unsupported features gracefully.

## 4. Retrieval-augmented generation

Retrieval pipeline:
1. Authenticate user.
2. Resolve workspace and permissions.
3. Classify query and required sources.
4. Search exact text and structured records.
5. Search embeddings where relevant.
6. Apply access filters before returning context.
7. Rank by relevance, recency and source quality.
8. Build a bounded context package.
9. Generate answer with source references.
10. Log retrieval metadata without leaking content.

AI must never retrieve records outside the user's permitted scope.

## 5. Memory model

Memory categories:
- Profile: stable user preferences explicitly provided or approved.
- Context: active project, goal or ongoing situation.
- Episodic: relevant past interaction/activity summary.

Memory lifecycle:
- Candidate extraction.
- User-visible review where appropriate.
- Save with source and timestamp.
- Relevance/expiry evaluation.
- User review/edit.
- Archive/delete.
- Propagate deletion to embeddings and caches.

Do not infer sensitive traits. Do not silently convert sensitive content into long-term memory. Do not treat model-generated guesses as facts.

## 6. Tool design

Every tool must have:
- Name and description.
- Strict input schema.
- Server-side authorization.
- Risk classification.
- Idempotency behaviour.
- Timeout.
- Output schema.
- Error mapping.
- Audit metadata.

Tool categories:
- Read: search tasks, retrieve events, list notes, summarize spending.
- Low-risk write: create task, create note, add reminder.
- Sensitive write: delete document, change financial record, alter sharing.
- External action: send email, submit form, publish content, make purchase.
- Desktop/browser action: interact with visible browser or approved local computer.

## 7. Approval policy

Require explicit confirmation for:
- Sending messages/emails.
- Publishing or sharing content.
- Purchasing or booking.
- Financial transfers or payment actions.
- Deleting or overwriting user files.
- Changing account/security settings.
- Submitting legal, government or high-impact forms.
- Any action with irreversible or external consequences.

Approvals must show a human-readable summary, destination, affected data, cost where known, risk and expiry. Approval applies only to the exact proposed action, not future unrelated actions.

## 8. Planning and execution

Use a structured plan:
- Goal.
- Assumptions.
- Steps.
- Required tools.
- Data sources.
- Dependencies.
- Risk levels.
- Approval points.
- Expected outcome.
- Verification method.

Execution state machine:
`PLANNING -> AWAITING_APPROVAL -> RUNNING -> SUCCEEDED | FAILED | CANCELLED | PAUSED`

A run may skip approval only for actions explicitly classified as safe and covered by policy.

## 9. Result verification

Examples:
- After creating a task, retrieve it and confirm persisted ID/title.
- After moving a file, verify destination exists and source state is expected.
- After sending an email, verify provider response and message ID.
- After creating an event, retrieve event and confirm timezone/time.
- If verification fails, report uncertainty/failure; never claim success.

## 10. Context and conversation UX

- Conversation title generation.
- Searchable history.
- User can delete conversations.
- Attachments linked to source records.
- Show source chips for retrieved internal data.
- Separate assistant response from tool execution cards.
- Display partial/final status.
- Allow cancellation of in-progress generation where supported.
- Preserve conversation isolation by user/workspace.

## 11. Cost and abuse controls

- Per-user and per-plan quotas.
- Per-tool rate limits.
- Max context and output budgets.
- File processing limits.
- Daily/monthly usage tracking.
- Model routing based on task complexity.
- Retry only transient failures.
- Prevent infinite agent loops and recursive tool calls.
- Require maximum step count and wall-clock budget per run.
