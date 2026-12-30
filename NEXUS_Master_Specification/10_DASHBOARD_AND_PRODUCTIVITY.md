# 10 — Dashboard, Goals, Tasks and Habits Specification

## 1. Home dashboard

### Widgets
- Greeting and date.
- Daily AI briefing.
- Agenda / next event.
- Priority tasks.
- Overdue tasks.
- Goal progress.
- Habit tracker.
- Financial snapshot.
- Upcoming bills/subscriptions.
- Recent notes/documents.
- Notifications.
- Recent activity.
- Quick actions.

### Widget interactions
- Add/remove.
- Reorder.
- Resize where supported.
- Hide/show.
- Configure data range.
- Open related module.
- Persist layout.
- Reset to default.

### Briefing rules
- Generated only from accessible data.
- Clearly identify the time range.
- Show links to source objects.
- Do not invent missing data.
- Distinguish urgent from merely suggested items.

## 2. Tasks

Fields:
- Title, description, status, priority.
- Due/start time and timezone.
- Recurrence.
- Parent task/subtask.
- Goal link.
- Tags and attachments.
- Created/completed timestamps.

Views:
- Inbox.
- Today.
- Upcoming.
- Overdue.
- Completed.
- By project/goal.
- Calendar.
- Board/list.

Actions:
- Create/edit/complete/reopen/archive/delete.
- Bulk update.
- Duplicate.
- Move due date.
- Add subtask.
- Convert to calendar block.

## 3. Goals and milestones

- Create goal with measurable or qualitative progress.
- Set target date.
- Add milestones.
- Link supporting tasks.
- Track progress history.
- Pause/resume/archive.
- Show goal timeline and blockers.
- AI may suggest milestones but user approves them.

## 4. Habits

- Daily, selected weekdays, weekly count or custom recurrence.
- Completion entries by local date.
- Streak calculation rules documented.
- Skip/rest days supported.
- Reminders.
- Calendar heatmap.
- Consistency analytics.
- Avoid shame-oriented language for missed habits.

## 5. Analytics

- Completion rate with explicit denominator/time window.
- Tasks completed over time.
- Overdue count.
- Goal progress.
- Habit consistency.
- Time-block allocation when time data exists.
- Exportable reports.

## 6. Acceptance criteria

- Task and goal ownership enforced.
- Recurrence behaves correctly across daylight-saving changes and timezone boundaries.
- Habit entry uniqueness per habit/local date.
- Dashboard metrics match underlying records.
- Widget layout persists across reload.
- All create/edit/delete operations have appropriate feedback and tests.
