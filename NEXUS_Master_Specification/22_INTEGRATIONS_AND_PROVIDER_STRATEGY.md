# 22 — Integrations and Provider Strategy

## 1. Integration principles

- Prefer official APIs over UI automation.
- Request minimum scopes.
- Explain scopes before consent.
- Encrypt tokens at rest.
- Support revoke/disconnect.
- Track sync status and errors.
- Respect provider quotas.
- Store external IDs and sync cursors.
- Handle provider deletion and token expiry.
- Do not assume an integration is available in every region/account.

## 2. Candidate providers

### Identity
- Google OAuth.
- Microsoft identity.

### Calendar and email
- Google Calendar.
- Gmail.
- Microsoft Outlook Calendar.
- Microsoft Graph Mail.

### Storage
- Google Drive.
- OneDrive.
- Dropbox.

### Productivity
- Notion.
- Todoist.
- Trello.
- Slack.
- GitHub.

### AI
- Gemini.
- OpenAI.

### Maps and travel
- Google Maps Platform or Mapbox.
- Place, routing and geocoding provider.
- Travel inventory provider where commercially and legally available.

### Notifications
- Email provider.
- Web Push.
- Optional SMS provider with cost controls.

### Billing
- Payment provider suitable for target geography and business entity.

## 3. Integration lifecycle

- Not connected.
- Authorization started.
- Connected.
- Syncing.
- Healthy.
- Needs reauthorization.
- Error.
- Disconnected.

## 4. Sync strategy

- Initial import with preview where appropriate.
- Incremental sync using provider cursors.
- Webhooks when supported.
- Periodic reconciliation.
- Deduplicate by provider ID.
- Conflict policy documented.
- User-visible last-sync timestamp.

## 5. No fake integration rule

If credentials are absent or provider setup is incomplete, show “Not configured” or “Connect account”. Never display fabricated connected status or sample records as the user's real data.
