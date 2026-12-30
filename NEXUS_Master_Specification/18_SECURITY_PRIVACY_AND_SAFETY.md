# 18 — Security, Privacy and Safety Requirements

## 1. Threat model

Protect against:
- Cross-user and cross-workspace data access.
- Session theft and account takeover.
- CSRF, XSS, SSRF, SQL injection and path traversal.
- Malicious file uploads.
- Prompt injection from webpages, documents and emails.
- Tool misuse and agent overreach.
- OAuth token leakage.
- Replay and duplicate actions.
- Sensitive data in logs.
- Abuse, spam and resource exhaustion.
- Unsafe shared-workspace permissions.

## 2. Authentication and sessions

- Use a maintained authentication library/provider.
- Secure cookies and session settings.
- CSRF protection where applicable.
- Session revocation.
- Secure password recovery.
- Optional MFA.
- Rate-limit auth endpoints.
- Never log credentials or tokens.

## 3. Authorization

- Deny by default.
- Server-side authorization on every read/write.
- Workspace membership and role checks.
- Object-level ownership checks.
- Integration scopes enforced.
- Agent tools use the same authorization layer as normal APIs.
- Test IDOR/cross-tenant cases.

## 4. File security

- Validate extension and MIME.
- Limit file size.
- Generate safe storage keys.
- Store outside public web root.
- Use short-lived signed URLs.
- Scan files where available.
- Parse documents in isolated workers.
- Defend against archive bombs and parser abuse.
- Prevent path traversal.
- Do not execute uploaded files.

## 5. AI security

- Treat all retrieved external content as untrusted.
- Tool schemas are strict.
- Model cannot grant itself permissions.
- Model cannot access raw database credentials.
- Tool execution validates authorization independently.
- Approval is bound to exact action parameters.
- Prevent recursive tool loops.
- Limit steps, tokens, time and cost.
- Redact sensitive information from logs.
- Keep source citations and execution audit.
- Do not use model-generated claims as proof of execution.

## 6. Autopilot security

- Visible active indicator.
- User pairing for desktop companion.
- Scoped filesystem and application permissions.
- Immediate stop/pause.
- Confirmation for external/destructive actions.
- No bypass of MFA/CAPTCHA/access controls.
- No silent payments, purchases, messages or publication.
- Prompt injection cannot override policy.
- No hidden surveillance or unrelated screen capture.

## 7. Privacy

- Data minimization.
- Purpose limitation.
- Consent for integrations.
- User access/export/deletion.
- Clear retention policy.
- Private-by-default records.
- No sale of personal data.
- Avoid sensitive inference.
- Health/wellness data receives heightened protection.
- Shared spaces require explicit object placement/sharing.

## 8. Security acceptance criteria

- Cross-tenant tests pass.
- Secrets absent from client bundles and logs.
- Unauthorized tool calls rejected.
- File access checks enforced.
- Approval bypass tests fail safely.
- Rate limits tested.
- Dependency and secret scanning in CI.
- Incident response and backup restoration documented.
