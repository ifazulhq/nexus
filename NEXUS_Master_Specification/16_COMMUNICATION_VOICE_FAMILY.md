# 16 — Communication, Voice and Family / Collaboration

## 1. Communication manager

- Connect supported email providers through OAuth.
- Search authorized messages.
- Summarize threads.
- Identify action items and follow-ups.
- Draft replies.
- Create follow-up reminders.
- Manage contacts and labels where provider permits.
- Show source provider and message reference.
- Respect provider quotas and scopes.
- Sending requires explicit confirmation.
- Do not claim a draft was sent unless provider confirms.

## 2. Voice

- Push-to-talk and supported live voice mode.
- Speech-to-text.
- Text-to-speech.
- Interruptible response.
- Spoken navigation and commands.
- Language selection.
- Noise/error feedback.
- Voice transcripts with user controls.
- Explicit microphone permission.
- Visible recording/listening indicator.
- Sensitive actions require the same approval as text commands.
- Retention and provider processing must be disclosed.

## 3. Family and shared spaces

### Workspace model
- Personal workspace remains private.
- Shared workspace can include invited members.
- Roles: owner, admin, member, viewer.
- Shared objects are explicitly placed in shared workspace.
- No automatic sharing of personal finance, private notes or AI history.

### Features
- Shared calendar.
- Shared tasks and goals.
- Grocery lists.
- Household expenses.
- Shared documents.
- Trip planning.
- Event planning.
- Activity feed.
- Member notifications.
- Invitations and revocation.
- Real-time updates.

### Safety
- Role and object-level access checks.
- Invite expiry.
- Remove member.
- Ownership transfer policy.
- Audit shared-object changes.
- Private data never becomes shared by inference.

## 4. Acceptance criteria

- Email sending cannot occur without approval.
- Voice recording is visibly indicated.
- Shared object permissions are tested for every role.
- A member removal revokes future access.
- Personal data remains isolated from shared workspaces.
