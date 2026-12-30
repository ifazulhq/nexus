# 24 — Release Checklist and Glossary

## 1. Release checklist

### Product
- Scope and acceptance criteria approved.
- User-facing copy reviewed.
- Empty/loading/error states complete.
- Feature flags and limitations documented.

### Engineering
- Lint/typecheck/tests/build pass.
- Database migrations reviewed and tested.
- API contracts documented.
- Background jobs idempotent.
- Logs and metrics configured.
- Performance checked.

### Security and privacy
- Authorization tests pass.
- Secrets scanned.
- Upload validation enabled.
- Sensitive logging reviewed.
- Consent and privacy controls present.
- Data export/deletion behaviour verified.
- Agent approvals tested.

### Operations
- Environment variables configured.
- Database backup configured.
- Restore procedure tested.
- Monitoring/alerts configured.
- Rollback plan prepared.
- Support and incident process documented.

## 2. Glossary

- **Workspace:** A container for records and membership; personal or shared.
- **Domain module:** A bounded area of business functionality.
- **Tool:** A typed, permission-checked operation available to AI/agents.
- **Agent run:** One user-requested multi-step execution.
- **Approval:** User consent for a specific proposed action.
- **Memory:** A selected, reviewable representation of useful context.
- **RAG:** Retrieval-augmented generation using relevant source material.
- **Integration:** Authorized connection to an external provider.
- **Workflow:** A saved sequence of triggers, conditions and actions.
- **Autopilot:** NEXUS agent capability for browser, file, app and computer tasks.
- **Companion:** Local desktop process that enables OS-level operations.
- **Idempotency:** Repeating an operation does not create duplicate side effects.
- **Tenant isolation:** Users/workspaces cannot access one another's private data.
- **Proactive insight:** A suggested action based on authorized user context.
