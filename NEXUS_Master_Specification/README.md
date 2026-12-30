# NEXUS — Master Product & Engineering Specification

**Product:** NEXUS  
**Tagline:** Your Life. Connected. Intelligent.  
**Document set:** Master specification v1.0  
**Purpose:** This repository is the source of truth for an AI coding agent and engineering team building NEXUS.

## 1. Product definition

NEXUS is a personal intelligence operating system: a unified, privacy-conscious workspace that helps an individual manage productivity, time, knowledge, money, everyday responsibilities, communication, and digital workflows. Its AI layer understands authorized user context, retrieves relevant information, proposes plans, and executes permitted actions through auditable tools.

NEXUS is not merely a chatbot, dashboard, or bundle of disconnected mini-apps. Its modules share identity, workspaces, permissions, search, notifications, activity history, design language, and an orchestration layer.

## 2. Non-negotiable product principles

1. **Real functionality:** No fake data, dead buttons, placeholder interactions, or simulated integrations presented as live.
2. **AI-native, not AI-dependent:** Core modules remain usable when AI is unavailable.
3. **Privacy by default:** Private user data is never exposed to another user or workspace.
4. **Permissioned agency:** AI tools can only perform explicitly authorized actions. Sensitive/external actions require confirmation unless a narrow, revocable automation permission exists.
5. **Modular architecture:** Domains have clear boundaries, contracts, and tests.
6. **Progressive delivery:** Build in verified phases; do not scaffold every feature and leave it incomplete.
7. **Accessible and responsive:** Desktop-first productivity experience, fully usable on tablet and mobile.
8. **Explainable outcomes:** AI and automation show what they accessed, what they changed, and whether execution succeeded.
9. **Recoverability:** Destructive actions require confirmation and should be reversible where practical.
10. **Cost-aware:** AI, storage, and background workloads must have quotas, usage visibility, and graceful degradation.

## 3. Product scope

The long-term product includes:
- Home dashboard and customizable widgets
- Intelligence: conversational assistant, context retrieval, memory, planning, tool execution
- Schedule: calendar, events, reminders, time blocking, availability
- Goals: goals, milestones, tasks, subtasks, habits, progress
- Finance: transactions, budgets, recurring subscriptions, savings goals, receipt capture
- Knowledge: notes, folders, documents, attachments, semantic search, knowledge graph
- Actions: visual workflows, triggers, conditions, actions, execution history
- Universal search and command centre
- Notifications and proactive insights
- Integrations hub
- Autopilot: browser, file, desktop and connected-app agents
- Daily life: shopping, travel, home and life administration
- Communication: connected email, contacts, follow-ups
- Voice interaction
- Family/shared spaces and collaboration
- Create studio: documents, spreadsheets, presentations, reports and content
- Protect: privacy, account security and risk assistance
- Analytics, billing, settings, export and account lifecycle

## 4. Product decisions currently assumed

These are the baseline decisions unless the product owner explicitly changes them:
- Web application first, responsive and PWA-capable.
- Personal workspace first; schema and authorization model support future shared workspaces.
- Free + Pro business model, with pricing decided after cost modelling.
- Finance starts with manual entry and CSV import; bank connectivity is a later provider-dependent capability.
- AI provider abstraction supports Gemini and OpenAI adapters; actual provider/model availability is configured by environment.
- Pure white “NEXUS Pearl” design, with optional dark/system theme later.
- Modular monolith initially; background worker and local desktop companion are separate deployable processes when required.
- Desktop-level computer control requires an explicit companion app/local agent; a web page alone cannot control arbitrary operating-system applications.

## 5. How an AI coding agent must use this specification

Read these files in order:
1. `01_PRODUCT_REQUIREMENTS.md`
2. `02_SCOPE_AND_RELEASES.md`
3. `03_UX_AND_DESIGN_SYSTEM.md`
4. `04_ARCHITECTURE.md`
5. `05_REPOSITORY_AND_ENGINEERING_RULES.md`
6. `06_DATA_MODEL.md`
7. `07_API_CONTRACTS.md`
8. `08_AI_INTELLIGENCE.md`
9. `09_AUTOPILOT_COMPUTER_USE.md`
10. Domain-specific module files
11. `18_SECURITY_PRIVACY_AND_SAFETY.md`
12. `19_TESTING_ACCEPTANCE_AND_QA.md`
13. `20_AGENT_EXECUTION_INSTRUCTIONS.md`

Do not interpret this document set as permission to implement every feature in one pass. Implement one phase at a time, preserving the existing repository and working features. Before coding, inspect the current repository, report its actual state, identify conflicts with this specification, and propose a safe implementation plan.

## 6. Definition of done

A feature is complete only when:
- UI is responsive and accessible.
- Server-side authorization is enforced.
- Data persists correctly.
- Validation and error handling exist.
- Loading, empty, success and failure states exist.
- Tests cover core behaviour and authorization boundaries.
- No dead controls remain.
- Documentation is updated.
- Manual verification steps are recorded.
