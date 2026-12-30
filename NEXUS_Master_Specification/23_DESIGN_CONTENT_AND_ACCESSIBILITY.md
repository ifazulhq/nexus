# 23 — Content Design, Accessibility and Localization

## 1. Content principles

- Clear, direct, human language.
- Avoid technical jargon in user-facing copy.
- Use specific action labels: “Create task”, “Save changes”, “Approve and send”.
- Distinguish “suggested”, “drafted”, “scheduled”, “sent” and “completed”.
- Explain why a permission is requested.
- Avoid shame or guilt in habit/productivity copy.
- Use honest error messages with recovery steps.

## 2. Accessibility

Target WCAG 2.2 AA for core flows:
- Keyboard navigation.
- Visible focus.
- Semantic landmarks and headings.
- Screen-reader labels.
- Accessible dialogs and menus.
- Sufficient contrast.
- Reduced motion.
- Text scaling.
- Non-colour status cues.
- Accessible chart summaries and data tables.
- Captions/transcripts for relevant media.

## 3. Localization

- Use locale-aware date, time and number formatting.
- Use timezone-aware calendar display.
- Store currency with every monetary value.
- Avoid concatenating translated sentence fragments.
- Prepare UI for longer translated strings.
- Start with English; design for additional languages.
- Keep original provider text where translation is not authoritative.

## 4. Responsive behaviour

- Desktop: full sidebar and multi-column workspace.
- Tablet: collapsible navigation and adaptive grids.
- Mobile: compact navigation, single-column content and touch-friendly controls.
- Complex workflow/knowledge graph editors may provide a simplified mobile experience but must remain usable.
