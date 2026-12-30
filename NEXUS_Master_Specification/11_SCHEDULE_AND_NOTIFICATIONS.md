# 11 — Schedule, Calendar and Notifications

## 1. Calendar

Views:
- Day.
- Week.
- Month.
- Agenda.

Event capabilities:
- Title, description, location.
- Start/end time.
- All-day.
- Timezone.
- Recurrence.
- Category/colour.
- Attendees (when supported).
- Source and external provider reference.
- Reminder configuration.
- Conflict display.

## 2. Timezone rules

- Store timestamps in UTC.
- Store IANA timezone for event interpretation.
- Preserve local wall-clock time for recurring events.
- Handle daylight-saving transitions.
- Display in user-selected timezone.
- Avoid ambiguous date parsing.

## 3. Reminders

- One-time and recurring.
- Related to task, event, subscription, bill, document expiry or custom reminder.
- Channels: in-app first; email/push when configured.
- Snooze and dismiss.
- Quiet hours and timezone.
- Deduplicate with idempotency keys.

## 4. Notifications centre

Categories:
- Tasks.
- Schedule.
- Goals.
- Finance.
- Documents.
- Workflows.
- Integrations.
- Agent runs.
- Security.
- Shared workspace.

Actions:
- Read/unread.
- Dismiss.
- Mark all read.
- Filter.
- Preferences by category/channel.
- Deep link to source.

## 5. Delivery architecture

- Queue-based dispatch.
- Retry transient failures.
- Dead-letter/failure tracking.
- Provider delivery status where available.
- Do not expose sensitive content in push previews by default.
- Respect user quiet hours and channel settings.

## 6. Acceptance criteria

- Reminders fire at the intended local time.
- Duplicate delivery is prevented where technically possible.
- User can disable channels/categories.
- Notifications link only to objects the user can access.
- Failed delivery is observable and retryable.
