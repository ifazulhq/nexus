# 14 — Autopilot, Browser Agent and Desktop Companion

## 1. User-facing modes

- Ask: answer and retrieve.
- Plan: propose a multi-step plan.
- Prepare: create drafts/staged changes.
- Execute: perform approved steps.
- Monitor: show progress and outcomes.

## 2. Browser agent

Capabilities:
- Open/search/navigate approved sites.
- Read visible content.
- Extract tables and product information.
- Compare sourced information.
- Fill fields.
- Download/upload approved files.
- Maintain task-scoped tabs.
- Capture task screenshots where needed.

Restrictions:
- Do not bypass CAPTCHA, MFA, paywalls or access controls.
- Do not evade bot detection.
- Do not scrape prohibited or private data.
- Do not use a logged-in session without explicit user pairing/authorization.
- Respect website terms and rate limits.
- Stop on security warnings or ambiguous consent.

## 3. File agent

Capabilities:
- Search configured roots.
- Create folders.
- Move/copy/rename.
- Read supported documents.
- Generate artifacts.
- Organize by user-approved rules.
- Preview bulk changes.

Restrictions:
- No unrestricted root access.
- No silent deletion/overwrite.
- Confirm bulk changes.
- Restrict symlink/path traversal.
- Validate file types and sizes.
- Scan uploads where infrastructure supports it.

## 4. Desktop companion

- Pairing and revocation.
- Visible active state.
- Permission scopes.
- OS-specific capability detection.
- Accessibility/UI automation adapter.
- Secure local communication.
- Signed update strategy.
- Pause/stop.
- Agent run log.
- Minimal local storage.
- No hidden screen recording.

## 5. Action risk matrix

| Risk | Examples | Default policy |
|---|---|---|
| Low | Search, read, summarize | Allowed within scope |
| Moderate | Create task, create folder, draft document | Allowed or preview according to user setting |
| High | Move many files, modify important records | Confirmation |
| Critical/external | Send, publish, purchase, pay, delete, submit | Explicit per-action confirmation |

## 6. Run lifecycle

- Created.
- Planning.
- Plan ready.
- Awaiting approval.
- Running.
- Paused.
- Verifying.
- Succeeded.
- Failed.
- Cancelled.

Every state transition must be validated server-side.

## 7. Acceptance criteria

- Agent never reports unverified success.
- Stop action is available during execution.
- User can inspect plan and history.
- Permission revocation takes effect.
- Prompt-injection test suite passes.
- High-risk operations are blocked without approval.
- Desktop companion can be disconnected safely.
