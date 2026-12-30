# 19 — Testing, Acceptance Criteria and QA

## 1. Test pyramid

### Unit tests
- Domain calculations.
- Validation.
- Recurrence logic.
- Budget calculations.
- Permission policies.
- Workflow state transitions.
- Agent risk classification.

### Integration tests
- Database repositories.
- API handlers.
- Auth/session.
- Workspace isolation.
- File metadata/storage adapter.
- AI tool authorization.
- Job queue and notifications.

### End-to-end tests
- Registration/onboarding.
- Create task and complete it.
- Create goal and milestone.
- Create event and reminder.
- Create note and upload document.
- Record transaction and view summary.
- Ask AI to retrieve data.
- Approve/reject an agent action.
- Create and run workflow.
- Invite/remove shared workspace member.

## 2. Mandatory cross-tenant tests

For every domain:
- User A cannot list User B's private records.
- User A cannot read User B's object by guessing ID.
- User A cannot update/delete User B's object.
- Workspace member permissions are enforced.
- Removed members lose access.
- AI retrieval cannot return unauthorized records.
- File download URL cannot be reused outside its intended authorization window.

## 3. Feature acceptance template

Every feature must specify:
- User story.
- Preconditions.
- Main success path.
- Validation rules.
- Error paths.
- Permission rules.
- Empty/loading states.
- Audit requirements.
- Tests.
- Manual verification steps.

## 4. UI quality checklist

- Responsive at mobile, tablet and desktop.
- Keyboard accessible.
- Focus visible.
- Correct labels.
- Reduced-motion support.
- No layout overflow.
- Loading/empty/error states.
- Consistent spacing and typography.
- No dead buttons.
- No misleading demo data.
- Charts have labels and accessible summaries.

## 5. Release gate

A phase cannot be marked complete until:
- Lint passes.
- Type checking passes.
- Unit tests pass.
- Relevant integration tests pass.
- E2E critical flows pass.
- Build succeeds.
- Security checks pass.
- Manual UI verification is recorded.
- Known limitations are documented.

## 6. Production smoke tests

- Sign in/out.
- Create/read/update/delete representative records.
- Confirm workspace isolation.
- Confirm file upload/download.
- Confirm notification delivery path.
- Confirm AI provider health/fallback.
- Confirm worker health.
- Confirm backup and restore process.
- Confirm monitoring receives errors.
