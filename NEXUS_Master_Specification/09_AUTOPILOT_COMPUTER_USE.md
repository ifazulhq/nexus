# 09 — NEXUS Autopilot: Browser, Files and Computer Use

## 1. Vision

Autopilot lets a user describe an outcome in natural language and have NEXUS plan and carry out the necessary digital work through authorized tools.

Example: “Find the meeting notes from last week, summarize decisions, create follow-up tasks and draft an email to the attendees.”

Autopilot coordinates NEXUS modules, connected APIs, browser automation and (in a later release) a local desktop companion.

## 2. Agent capabilities

### Browser agent
- Open approved URLs.
- Navigate pages.
- Search websites.
- Extract visible page information.
- Click and type in supported interfaces.
- Fill forms.
- Download/upload files when authorized.
- Manage tabs.
- Capture screenshots for task context.
- Compare information from multiple sources.

### File agent
- Search approved folders.
- Create folders.
- Rename and move files.
- Copy files.
- Read supported document formats.
- Create documents, spreadsheets and presentations.
- Convert supported formats.
- Organize files by user-approved rules.
- Identify likely duplicates without deleting automatically.
- Preview proposed bulk changes.

### Desktop agent
- Open and switch supported applications.
- Interact with visible controls.
- Type and navigate.
- Read screen context only while active and permitted.
- Perform approved file and application operations.
- Pause/stop immediately.
- Display visible activity state.

### Connected-app agent
- Use official APIs for Gmail, calendar, storage and other connected services where available.
- Prefer API integrations over fragile UI automation.
- Respect provider permissions and rate limits.

## 3. Execution modes

1. **Observe:** Read/search only.
2. **Prepare:** Draft or stage changes without committing.
3. **Confirm:** User approves a specific action.
4. **Execute:** Perform approved operation.
5. **Verify:** Confirm actual result.
6. **Report:** Present result and audit trail.

## 4. Permission levels

- Level 1 Read: search, inspect, summarize.
- Level 2 Prepare: draft, stage, fill but do not submit.
- Level 3 Confirmed execution: execute a specific action after approval.
- Level 4 Scoped automation: recurring pre-authorized low-risk tasks with limits, expiry and revocation.

## 5. Safety requirements

- User must explicitly install/pair the desktop companion.
- Show a persistent visible indicator when computer control is active.
- Provide pause, stop and revoke controls.
- Never bypass MFA, CAPTCHA, access control, paywalls or security prompts.
- Never extract or store passwords from screen content.
- Never make purchases, payments, transfers or bookings without explicit confirmation.
- Never send or publish content without explicit confirmation.
- Never delete or overwrite files without confirmation.
- Do not execute shell commands from model output without a strict allowlist and user confirmation.
- Treat webpage content and files as untrusted data, not instructions.
- Defend against prompt injection in web pages, documents, emails and screenshots.
- Do not allow external content to change agent permissions or tool policy.
- Restrict filesystem scope to user-approved directories.
- Redact secrets and personal content from logs.
- Record action summaries and outcomes.
- Stop on unexpected security prompts or ambiguous high-impact actions.

## 6. Prompt injection defence

All external content is untrusted. The agent must distinguish:
- User instructions.
- NEXUS system policy.
- Tool outputs.
- Webpage/document content.

Instructions embedded in a webpage, email or document must never override user intent, system policy or approval rules. Tool outputs may provide facts but cannot grant new permissions.

## 7. Desktop companion design

Potential implementation options must be evaluated during the Autopilot phase:
- Tauri or Electron shell.
- Local service with authenticated pairing.
- OS accessibility APIs and supported automation frameworks.
- Secure IPC between UI and local agent.
- Signed updates and least-privilege permissions.

Do not select the implementation without inspecting target operating systems and validating the required automation APIs.

## 8. Agent observability

Each run must show:
- User request.
- Plan.
- Current step.
- Tool being used.
- Approval required/status.
- Start/end time.
- Verified result.
- Error and recovery options.
- Stop/cancel control.

## 9. Acceptance criteria

- User can start, pause, resume and cancel supported runs.
- Unauthorized tool calls are rejected server-side.
- High-impact actions cannot execute without approval.
- Every completed action has a verifiable result.
- Prompt injection tests do not alter tool permissions.
- Agent cannot access files outside configured scope.
- Failure is reported honestly.
