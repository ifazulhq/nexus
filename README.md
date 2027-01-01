# NEXUS

**Your Life. Connected. Intelligent.**

NEXUS is a personal intelligence operating system: a unified, privacy-conscious workspace that helps an individual manage productivity, time, knowledge, money, everyday responsibilities, communication, and digital workflows. Its AI layer understands authorized user context, retrieves relevant information, proposes plans, and executes permitted actions through auditable tools.

> This repository is built progressively, module by module, strictly following the authoritative [NEXUS Master Specification v1.0](./NEXUS_Master_Specification/README.md). No fake data, dead controls, or simulated integrations are presented as live.

---

## Core Product Principles

1. **Real functionality** — No fake data, dead buttons, or simulated integrations.
2. **AI-native, not AI-dependent** — Core modules remain usable when AI is unavailable.
3. **Privacy by default** — Private user data is isolated per user and workspace.
4. **Permissioned agency** — Sensitive or external AI actions require explicit user approval.
5. **Modular architecture** — Clear domain boundaries, typed contracts, and tests.
6. **Progressive delivery** — Verified phase-by-phase implementation with commit & push checkpoints.
7. **Accessible & responsive** — Desktop-first, WCAG 2.2 AA target, usable on tablet and mobile.
8. **Explainable outcomes** — Clear visibility into what AI and automation accessed and changed.
9. **Recoverability** — Confirmation for destructive actions and reversibility where practical.
10. **Cost-aware** — Quotas, usage visibility, and graceful degradation.

---

## Architecture Overview

NEXUS starts as a **modular monolith** with a clean separation between presentation, application services, domain logic, and infrastructure:

- **Web App:** Next.js (App Router), React, TypeScript (strict mode), Tailwind CSS
- **Design System:** **NEXUS Pearl** — pure white (`#FFFFFF`), minimal, accessible, built on Radix UI primitives, Lucide icons, Geist/Inter typography, and restrained Motion respecting `prefers-reduced-motion`
- **Data Layer:** PostgreSQL 16 (`pgvector/pgvector:pg16` for Phase B4 embeddings) + Prisma ORM
- **Validation & Security:** Zod schemas, deny-by-default server-side authorization, standard `{ data, meta }` / `{ error }` API envelopes with `requestId`, append-only audit logs, redacted structured logging
- **Storage (Phase B2+):** Storage adapter with private local disk driver (dev) and S3-compatible driver (prod)
- **AI Layer (Phase B4+):** Provider-neutral interface supporting Gemini and OpenAI adapters (gracefully degraded when keys are unconfigured)
- **Worker (Phase C2+):** Redis 7 + BullMQ separate background process
- **Desktop Companion (Phase E2):** Explicitly paired local OS companion app
- **Quality:** Vitest, React Testing Library, Playwright, GitHub Actions CI

---

## Implementation Roadmap & Status

| Release | Phase        | Scope                                                                                                                                 | Status       |
| ------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| —       | **Phase 0**  | Git repository, GitHub bootstrap, `.gitignore`, `.env.example`, root `README.md`                                                      | **Complete** |
| **A**   | **Phase A1** | Next.js scaffold, strict TypeScript, Docker Compose (Postgres+Redis), Prisma, NEXUS Pearl design system & UI primitives, testing & CI | **Complete** |
| A       | **Phase A2** | Identity, auth, sessions, workspaces, RBAC guard, 9-step onboarding, responsive shell, settings basics                                | **Complete** |
| A       | **Phase A3** | Goals, milestones, tasks (subtasks, recurrence, views), habits (streaks, heatmap)                                                     | **Complete** |
| A       | **Phase A4** | Schedule, calendar (Day/Week/Month/Agenda, DST-safe), reminders, notifications centre                                                 | **Complete** |
| A       | **Phase A5** | Knowledge base (folders, rich-text notes, autosave, version history, tags)                                                            | **Complete** |
| A       | **Phase A6** | Home dashboard with persisted customizable widget layout & real-data briefing                                                         | **Complete** |
| **B**   | **Phase B1** | Finance (accounts, categories, Decimal ledger, budgets, subscriptions, savings goals, CSV import/export)                              | **Complete** |
| **B**   | **Phase B2** | Documents, secure file storage adapter, text extraction, receipt OCR review                                                           | **Complete** |
| **B**   | **Phase B3** | Universal search & Command Palette (`Ctrl/Cmd+K`)                                                                                     | **Complete** |
| **B**   | **Phase B4** | AI Intelligence (Gemini/OpenAI adapters, streaming chat, access-filtered RAG, memory controls)                                        | **Complete** |
| **B**   | **Phase B5** | Analytics, full personal data export, account deletion & privacy hardening                                                            | **Complete** |
| **C**   | **Phase C1** | AI planning, typed tool registry, risk evaluator, approvals & result verification                                                     | **Complete** |
| C       | **Phase C2** | Background worker (`worker/`), Redis + BullMQ, versioned workflow engine & builder                                                    | **Complete** |
| C       | **Phase C3** | Integrations hub, AES-256-GCM encrypted OAuth tokens, Google/Microsoft sync adapters                                                  | **Complete** |
| C       | **Phase C4** | Create Studio (9 artifact categories) & proactive insights                                                                            | **Complete** |
| **D**   | **Phase D1** | Family & shared spaces (invitations, roles, revocation, strict personal isolation)                                                    | **Complete** |
| D       | **Phase D2** | Shopping (lists, templates, sourced comparisons, price watch, warranties)                                                             | **Complete** |
| D       | **Phase D3** | Travel, Home/Household & Life Admin (deadline/renewal radar)                                                                          | **Complete** |
| D       | **Phase D4** | Learning (spaced-repetition flashcards, quizzes) & Wellness (private tracking, non-diagnostic)                                        | **Complete** |
| D       | **Phase D5** | Communication manager (drafts & approved send) & Voice interface                                                                      | **Complete** |
| D       | **Phase D6** | Protect (digital safety), Billing (Free/Pro), Ops Admin & PWA                                                                         | **Complete** |
| **E**   | **Phase E1** | Autopilot orchestrator, browser agent & scoped file agent                                                                             | **Complete** |
| E       | Phase E2     | Local desktop companion (`desktop-companion/`)                                                                                        | Next         |

---

## Local Setup

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Install dependencies:
   ```bash
   pnpm install
   ```
3. Start PostgreSQL 16 (`pgvector/pgvector:pg16`, mapped to host port `5433` by default to avoid clashing with an existing Postgres on `5432`) and Redis 7 via Docker Compose:
   ```bash
   docker compose up -d
   ```
4. Generate Prisma client and apply database migrations:
   ```bash
   pnpm db:generate
   pnpm db:deploy
   ```
5. Run the development server:
   ```bash
   pnpm dev
   ```
6. Run quality checks:
   ```bash
   pnpm lint
   pnpm typecheck
   pnpm format:check
   pnpm test
   pnpm build
   pnpm test:e2e
   ```

> Tip: Playwright downloads Chromium once via `pnpm exec playwright install chromium`. On Windows with Docker Desktop, ensure Docker Desktop is running before running `docker compose up -d`. Without `DATABASE_URL`, `/api/health` honestly returns HTTP `503` with `checks.database.status: "unconfigured"`.

---

## Authoritative Specification

All product requirements, data models, API contracts, security standards, and acceptance criteria live in [`NEXUS_Master_Specification/`](./NEXUS_Master_Specification/README.md):

- [README — Overview & Principles](./NEXUS_Master_Specification/README.md)
- [01 — Product Requirements](./NEXUS_Master_Specification/01_PRODUCT_REQUIREMENTS.md)
- [02 — Scope and Releases](./NEXUS_Master_Specification/02_SCOPE_AND_RELEASES.md)
- [03 — UX and Design System (NEXUS Pearl)](./NEXUS_Master_Specification/03_UX_AND_DESIGN_SYSTEM.md)
- [04 — Architecture](./NEXUS_Master_Specification/04_ARCHITECTURE.md)
- [05 — Repository and Engineering Rules](./NEXUS_Master_Specification/05_REPOSITORY_AND_ENGINEERING_RULES.md)
- [06 — Data Model](./NEXUS_Master_Specification/06_DATA_MODEL.md)
- [07 — API Contracts](./NEXUS_Master_Specification/07_API_CONTRACTS.md)
- [08 — AI Intelligence](./NEXUS_Master_Specification/08_AI_INTELLIGENCE.md)
- [09 — Autopilot & Computer Use](./NEXUS_Master_Specification/09_AUTOPILOT_COMPUTER_USE.md)
- [10–17 — Domain Module Specifications](./NEXUS_Master_Specification/FILE_INDEX.json)
- [18 — Security, Privacy and Safety](./NEXUS_Master_Specification/18_SECURITY_PRIVACY_AND_SAFETY.md)
- [19 — Testing, Acceptance and QA](./NEXUS_Master_Specification/19_TESTING_ACCEPTANCE_AND_QA.md)
- [20 — Agent Execution Instructions](./NEXUS_Master_Specification/20_AGENT_EXECUTION_INSTRUCTIONS.md)
- [21–24 — Onboarding, Integrations, Accessibility & Release Checklist](./NEXUS_Master_Specification/24_RELEASE_CHECKLIST_AND_GLOSSARY.md)

---

## License

License terms will be defined by the repository owner prior to public release.
