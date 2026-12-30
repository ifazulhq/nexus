# 02 — Scope, Modules and Release Strategy

## 1. Product module map

### Core workspace
1. Home Dashboard
2. Intelligence
3. Schedule
4. Goals & Tasks
5. Finance
6. Knowledge
7. Actions / Workflow Automation
8. Universal Search
9. Notifications
10. Integrations
11. Analytics
12. Settings and Privacy

### Extended daily-life ecosystem
13. Autopilot
14. Shopping
15. Travel
16. Home / Household
17. Life Admin
18. Communication
19. Learning
20. Wellness
21. Voice
22. Family / Shared Spaces
23. Create Studio
24. Protect / Digital Safety

## 2. Release tiers

### Release A — Foundational usable product
- Auth and personal workspace.
- Design system and responsive shell.
- Dashboard with real data.
- Tasks, goals, habits.
- Calendar and reminders.
- Notes and folders.
- Notifications.
- User settings and privacy basics.

### Release B — Connected personal workspace
- Finance and budgets.
- File/document storage.
- Universal search.
- AI assistant with authorized read tools.
- AI memory controls.
- Analytics.
- CSV import/export.

### Release C — Action-capable intelligence
- AI planning.
- Tool execution and approval.
- Workflow engine.
- Integration framework.
- Email/calendar integrations.
- AI-generated reports and content.
- Proactive insights.

### Release D — Everyday life ecosystem
- Shopping, travel, home and life admin.
- Learning and wellness.
- Shared spaces and family.
- Voice interface.
- Expanded notifications.

### Release E — Autopilot platform
- Browser agent.
- File agent.
- Desktop companion/local agent.
- Cross-application task orchestration.
- Execution recording and verification.
- Scoped recurring automation.
- Advanced agent safety controls.

## 3. Explicitly out of scope for initial releases
- Unrestricted autonomous access to a user's entire computer.
- Silent sending of messages or emails.
- Silent purchases, money transfers or financial account changes.
- Medical diagnosis or treatment recommendations.
- Password vault implementation from scratch.
- Scraping or automation that bypasses site protections.
- Bank integrations without an approved provider and jurisdiction review.
- Public social network features before moderation, abuse and privacy systems are ready.

## 4. Feature completeness rule

A module is not “done” merely because its page exists. Each object type must support its defined lifecycle, persistence, validation, authorization, search/filtering where applicable, empty/loading/error states, tests and documentation.
