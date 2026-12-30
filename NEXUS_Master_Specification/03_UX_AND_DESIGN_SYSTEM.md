# 03 — UX and Design System: NEXUS Pearl

## 1. Art direction

Name: **NEXUS Pearl**  
Direction: pure white, minimal, sophisticated, Apple-inspired, with restrained futuristic AI accents.

The product should feel calm, precise, premium and trustworthy. Avoid generic dashboard clutter, excessive gradients, excessive glassmorphism, decorative charts and over-animated interfaces.

## 2. Colour tokens

Use semantic design tokens, not scattered hard-coded colours.

- `--background`: `#FFFFFF`
- `--surface`: `#FFFFFF`
- `--surface-subtle`: `#F7F8FA`
- `--surface-muted`: `#F1F3F6`
- `--text-primary`: `#17191F`
- `--text-secondary`: `#777E8C`
- `--text-tertiary`: `#9AA1AD`
- `--border`: `#E8EBF0`
- `--border-strong`: `#D9DEE7`
- `--accent`: `#526DF5`
- `--accent-hover`: darker accessible blue derived and tested
- `--ai-violet`: `#A78BFA`
- `--success`: `#16A68A`
- `--warning`: `#E6A23C`
- `--danger`: accessible red selected during implementation
- `--focus-ring`: accessible blue with sufficient contrast

Do not use colour alone to communicate status. Pair status with text/icon.

## 3. Typography

Preferred stack:
- Primary: Inter or Geist Sans.
- Display: Geist Sans.
- Code: Geist Mono.

Hierarchy:
- Display headings: restrained, high clarity.
- Page title: 28–36 px desktop, responsive smaller.
- Section title: 18–22 px.
- Body: 14–16 px.
- Metadata: 12–13 px.
- Dense tables: readable, not below accessible minimum without user scaling.

Use tabular numerals for financial values and metrics. Avoid excessive italic text and all-caps labels.

## 4. Layout and spacing

- 4 px base spacing scale.
- Desktop sidebar: approximately 240–260 px, collapsible.
- Main content max width appropriate to page; data-heavy pages can use wider layouts.
- Header includes page context, global search/command entry and account actions.
- Generous whitespace, consistent alignment and clear information hierarchy.
- Mobile navigation uses a compact menu or bottom navigation where suitable.
- Avoid horizontal overflow.

## 5. Component rules

Build reusable primitives:
- Button: primary, secondary, ghost, destructive, icon-only.
- Input, textarea, select, combobox, date/time picker.
- Checkbox, radio, switch.
- Dialog, drawer, popover, tooltip.
- Dropdown/menu and command palette.
- Tabs, breadcrumbs and pagination.
- Card, stat card, data table, chart container.
- Badge/status indicator.
- Toast/notification.
- Skeleton/loading state.
- Empty state and error state.
- Confirm dialog.
- File uploader and preview.
- Rich text editor.
- Calendar/event card.
- Task row and goal progress.
- AI message, citation/source chip, tool execution card and approval panel.

All interactive controls require keyboard support, focus visibility, accessible names and disabled/loading states.

## 6. Motion

Use Motion/Framer Motion selectively:
- 150–250 ms micro-interactions.
- Smooth route/panel transitions.
- Subtle hover/focus feedback.
- Skeletons for loading.
- Streaming AI output.
- Respect `prefers-reduced-motion`.
- Avoid animations that delay user action or obscure state.

## 7. Information architecture

Primary navigation:
- Overview
- Intelligence
- Schedule
- Goals & Tasks
- Finance
- Knowledge
- Actions

Secondary navigation:
- Search
- Notifications
- Integrations
- Analytics
- Settings

Daily-life capabilities may be grouped under a “Life” area or exposed contextually; do not overload the primary sidebar. Navigation must be validated through usability testing.

## 8. UX states

Every page and data component must define:
- First-use empty state.
- Empty filtered state.
- Loading state.
- Partial-data state.
- Error state with retry where appropriate.
- Success feedback.
- Permission-denied state.
- Offline/degraded state where applicable.

## 9. AI UX

- Clearly label AI-generated content.
- Stream responses where supported.
- Show sources for retrieved NEXUS data.
- Distinguish suggestions from completed actions.
- Present plans and approvals before high-impact actions.
- Display execution progress and final verified result.
- Offer stop/cancel controls for long-running work.
- Provide feedback and report-incorrect-result controls.
- Never use fake typing or fake “thinking” states to disguise a failed request.
