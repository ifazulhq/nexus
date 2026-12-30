# 05 — Repository Structure and Engineering Rules

## 1. Suggested repository structure

Adapt this to the existing repository rather than replacing it blindly.

```text
nexus/
├── docs/
│   └── specification/
├── public/
├── prisma/
│   ├── schema.prisma
│   └── migrations/
├── src/
│   ├── app/
│   │   ├── (marketing)/
│   │   ├── (auth)/
│   │   ├── (app)/
│   │   └── api/
│   ├── components/
│   │   ├── ui/
│   │   ├── layout/
│   │   ├── dashboard/
│   │   └── shared/
│   ├── domains/
│   │   ├── identity/
│   │   ├── workspace/
│   │   ├── tasks/
│   │   ├── goals/
│   │   ├── habits/
│   │   ├── calendar/
│   │   ├── finance/
│   │   ├── knowledge/
│   │   ├── intelligence/
│   │   ├── workflows/
│   │   └── ...
│   ├── lib/
│   │   ├── auth/
│   │   ├── db/
│   │   ├── env/
│   │   ├── logging/
│   │   └── security/
│   ├── server/
│   │   ├── services/
│   │   ├── repositories/
│   │   └── jobs/
│   ├── styles/
│   └── types/
├── worker/
├── desktop-companion/       # introduced only in Autopilot desktop phase
├── tests/
├── .env.example
├── README.md
└── package.json
```

## 2. Engineering rules

- TypeScript strict mode; avoid `any`.
- Validate all untrusted input with schemas.
- Never trust client-provided user/workspace IDs without server authorization.
- Keep secrets server-only.
- Use server components by default; add client components only when interaction requires them.
- Keep business logic out of page components.
- Use repository/service boundaries for database access.
- Use transactions for multi-record invariants.
- Use pagination for potentially large collections.
- Use stable sorting and explicit timezone handling.
- Avoid N+1 queries.
- Add indexes based on actual query patterns.
- Use idempotency keys for retried external or agent actions.
- Do not swallow errors.
- Never return raw database errors to users.
- Add tests for permissions and ownership.
- Avoid speculative abstractions; build reusable patterns after confirming repeated needs.
- Keep dependencies minimal and maintained.
- Do not expose internal implementation details or secrets in client bundles.

## 3. Naming and code style

- Use descriptive names.
- Use consistent singular/plural naming.
- Use explicit status enums.
- Use UTC timestamps in storage and convert for display.
- Keep API responses typed and consistent.
- Document non-obvious business rules.
- Prefer small functions with one responsibility.
- Avoid giant route handlers and giant components.

## 4. Environment variables

Create `.env.example` with placeholders only. Expected categories:
- DATABASE_URL
- AUTH_SECRET and provider configuration
- AI provider keys
- Redis connection
- Object storage credentials
- OAuth client IDs/secrets
- Email/notification provider
- Monitoring DSN
- Billing provider keys

Never commit real credentials. Validate required variables at startup and document optional vs required variables per phase.
