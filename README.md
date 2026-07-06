# Task Management API

A backend API that is the source of truth for a team's work items. Managers create and assign tasks; workers pick them up and advance them to completion. Every assignment sends a **real email** and is recorded, and every meaningful change is captured in an append-only audit trail — so the system can always answer *who did what, when, and whether the assignee was notified*.

Backend only. No frontend, no real login/signup, no multi-tenancy.

---

## Table of contents

- [Stack](#stack)
- [Quick start](#quick-start)
- [Simulated authentication](#simulated-authentication)
- [API overview](#api-overview)
- [Interactive API docs (Swagger)](#interactive-api-docs-swagger)
- [Domain model & state machine](#domain-model--state-machine)
- [Key design decisions](#key-design-decisions)
- [Error contract](#error-contract)
- [Email & notifications](#email--notifications)
- [Traceability & observability](#traceability--observability)
- [Testing](#testing)
- [curl walkthrough](#curl-walkthrough)
- [Interpretation & assumptions](#interpretation--assumptions)
- [Reflections](#reflections)
- [What I'd add before production](#what-id-add-before-production)
- [AI usage disclosure](#ai-usage-disclosure)

---

## Stack

- **NestJS + TypeScript** — clear module boundaries and a natural home for domain methods, policies, and DI.
- **PostgreSQL + TypeORM** — relational data, migrations, and behavior encapsulated on entities. Concurrency control via a version column checked under a row lock.
- **Nodemailer + SMTP** — real email at runtime. Local review uses **Mailpit**, a real SMTP server with a web inbox (not a mock).
- **class-validator / class-transformer** — DTO validation.
- **Jest + Supertest** — unit tests for the domain/policies and e2e tests for permissions, the workflow, and concurrency.
- **Docker Compose** — Postgres + Mailpit.

Requires **Node 20+** and **Docker**.

---

## Quick start

```bash
# 1. Install dependencies
npm install

# 2. Copy env (defaults point at the Docker Postgres + Mailpit — no editing needed for local review)
cp .env.example .env

# 3. Start Postgres + Mailpit
docker compose up -d

# 4. Create the schema
npm run migration:run

# 5. Seed users + example tasks (idempotent — safe to re-run)
npm run seed

# 6. Start the API (watch mode, port 3000)
npm run start:dev
```

**Shortcuts** (composite npm scripts that chain the steps above):

```bash
npm run setup   # docker up (waits for healthy) + migrate + seed  — then run `npm run start:dev`
npm run reset   # wipe the DB volume, recreate, migrate, seed  — a clean slate
npm run verify  # build + unit tests + e2e tests
```

- API base URL: `http://localhost:3000/api/v1`
- Health checks (unprefixed): `http://localhost:3000/health`, `/health/ready`
- Swagger UI: `http://localhost:3000/docs` (raw OpenAPI JSON at `/docs-json`)
- **Mailpit web inbox: http://localhost:8025** — assignment emails land here. This is the step that confirms email is real.

> If port `5432` is already in use on your machine, set `DATABASE_PORT` in `.env` to a free port (the Docker Compose host binding is parameterized to match it). The container's internal port is unchanged.

---

## Simulated authentication

The prompt states users already exist and identity is handled by another system, so there is no login/signup/passwords. Instead, send the acting user's id in a header:

```
X-User-Id: <seeded-user-id>
```

Middleware loads that user and attaches it to the request as `currentUser`.

- Missing header → `401 AUTH_REQUIRED`
- Unknown or inactive user → `401 INVALID_ACTOR`

Seeded users (fixed UUIDs, from the seed):

| Role    | Name          | UUID                                   |
| ------- | ------------- | -------------------------------------- |
| MANAGER | Maya Manager  | `11111111-1111-1111-1111-111111111111` |
| WORKER  | Noah Worker   | `22222222-2222-2222-2222-222222222222` |
| WORKER  | Olivia Worker | `33333333-3333-3333-3333-333333333333` |

```bash
# Act as the manager:
curl -H "X-User-Id: 11111111-1111-1111-1111-111111111111" http://localhost:3000/api/v1/users/me
# Act as a worker:
curl -H "X-User-Id: 22222222-2222-2222-2222-222222222222" http://localhost:3000/api/v1/users/me
```

---

## API overview

All business endpoints are under `/api/v1` and require a valid `X-User-Id`. Health checks are unprefixed, unauthenticated, and version-neutral.

Versioning uses NestJS URI versioning (`enableVersioning` with `defaultVersion: '1'`), so every controller serves `v1` today without per-endpoint annotations. Shipping a breaking `v2` later means adding controllers marked `version: '2'` (reusing the same services) and tagging unchanged endpoints with `@Version(['1', '2'])` — no URL or client changes for `v1`.

| Method  | Path                                                         | Who         | Purpose                                                      |
| ------- | ------------------------------------------------------------ | ----------- | ------------------------------------------------------------ |
| `GET`   | `/health`                                                    | anyone      | Liveness                                                     |
| `GET`   | `/health/ready`                                              | anyone      | Readiness (Postgres gating; SMTP best-effort)                |
| `GET`   | `/api/v1/users/me`                                           | any actor   | The authenticated user                                       |
| `POST`  | `/api/v1/tasks`                                              | manager     | Create a task (starts `UNASSIGNED`)                          |
| `GET`   | `/api/v1/tasks`                                              | any actor   | List tasks (managers: all; workers: scoped to their own)     |
| `GET`   | `/api/v1/tasks/my-queue`                                     | worker      | The worker's own queue (`ASSIGNED`/`IN_PROGRESS` by default) |
| `GET`   | `/api/v1/tasks/:taskId`                                      | manager/own | Task detail incl. recent events + notifications              |
| `GET`   | `/api/v1/tasks/:taskId/events`                               | manager/own | Task audit trail                                             |
| `GET`   | `/api/v1/tasks/:taskId/notifications`                        | manager     | Notification records for the task                            |
| `POST`  | `/api/v1/tasks/:taskId/assignment`                           | manager     | Assign / reassign (sends email, records notification)        |
| `PATCH` | `/api/v1/tasks/:taskId/status`                               | assignee    | Worker advances the task forward                             |
| `POST`  | `/api/v1/tasks/:taskId/reopen`                               | manager     | Controlled backward transition (requires a reason)           |
| `POST`  | `/api/v1/tasks/:taskId/notifications/:notificationId/resend` | manager     | Retry a failed/pending notification                          |

Every mutating task endpoint (`assignment`, `status`, `reopen`) requires an `expectedVersion` in the body — see [Optimistic locking](#3-optimistic-locking-is-mandatory-on-task-mutations). Lists are paginated (`page`, `limit`, plus filters like `status`, `assigneeId`, `creatorId`, `sortBy`, `sortOrder`).

---

## Interactive API docs (Swagger)

With the app running, **http://localhost:3000/docs** serves an interactive Swagger UI; the raw OpenAPI document is at `/docs-json`. Both are unauthenticated, like the health probes.

To call endpoints from the UI, click **Authorize** and paste a seeded user id as the `X-User-Id` value (manager: `11111111-1111-1111-1111-111111111111`). The authorization persists across page reloads.

Schemas are inferred at build time by the `@nestjs/swagger` CLI plugin from the DTOs' TypeScript types and `class-validator` constraints, so the docs track the code without duplicating annotations. Error responses reference the shared [error contract](#error-contract) and name the domain error codes each endpoint can return (e.g. `CONCURRENT_UPDATE` on 409).

---

## Domain model & state machine

**Roles.** `MANAGER` creates, lists everything, assigns/reassigns, reopens. `WORKER` sees and advances only their own tasks.

**Task statuses and the only allowed transitions:**

```
UNASSIGNED  ──assign(manager)──▶      ASSIGNED
ASSIGNED    ──start(assignee)──▶      IN_PROGRESS
IN_PROGRESS ──complete(assignee)──▶   COMPLETED
ASSIGNED    ──reassign(manager)──▶    ASSIGNED       (new assignee)
IN_PROGRESS ──reopen(manager)──▶      ASSIGNED       (requires reason)
COMPLETED   ──reopen(manager)──▶      ASSIGNED       (requires reason, clears completedAt)
```

Deliberate constraints (these are intentional, not omissions):

- **No `ASSIGNED → COMPLETED` shortcut.** Every task passes through `IN_PROGRESS` so managers can see in-flight work.
- **Workers only move forward.** The only backward move is manager-only `reopen`, which requires an auditable `reason` and lands on `ASSIGNED`.
- **`IN_PROGRESS`/`COMPLETED` tasks are not reassigned directly** — reopen first (with a reason), then reassign from `ASSIGNED`.

**Supporting entities:**

- `TaskEvent` — append-only audit trail: `CREATED`, `ASSIGNED`, `REASSIGNED`, `STATUS_CHANGED`, `COMPLETED`, `REOPENED`, each with from/to status, from/to assignee, and `metadata` (e.g. the reopen reason).
- `AssignmentNotification` — `PENDING | SENT | FAILED` with `providerMessageId` / `failureReason`. Makes "was the assignee notified?" queryable.

---

## Key design decisions

### 1. Business rules live in the domain, not in controllers

Controllers translate HTTP → application commands. Services orchestrate use cases, transactions, and email. **Invariants live on the `Task` entity** (`assignTo`, `changeStatus`, `reopen`) and in small **policies** (`TaskTransitionPolicy`, `TaskPermissionPolicy`). There are intentionally **no `*.repository.ts` files** — TypeORM's injected `Repository<T>` is used directly; reusable logic is a policy or a domain method, not a data-access layer.

### 2. An email failure never fails an assignment

Assignment is the business truth ("the manager assigned X to Y"); the email is a guaranteed-to-be-attempted, traceable side effect. The flow:

1. Validate role/ownership/state rules.
2. In **one transaction**: persist the assignment + `TaskEvent` + `AssignmentNotification(PENDING)`, then commit.
3. **After commit**, attempt the real send and mark the notification `SENT` or `FAILED`.
4. Always respond `200/201` with `notification.status` in the body.

A failed SMTP send is a **notification state**, not an operation error — there is no error code that makes assignment fail on email. (This is a minimal in-process outbox; the production version just moves the retry to a worker.) The dedicated **resend** endpoint closes the loop for `FAILED` notifications.

### 3. Optimistic locking is mandatory on Task mutations

Every mutating endpoint (`assignment`, `status`, `reopen`) requires `expectedVersion` in the body. The guarantee is enforced in two steps inside the mutation's transaction:

- The task row is loaded with a row lock (`SELECT … FOR UPDATE`), so concurrent writers serialize on the row instead of racing.
- The locked row's `version` is compared against `expectedVersion` → `409 CONCURRENT_UPDATE`. Because the compare happens under the lock, it rejects both stale clients and true races: the losing writer re-reads the winner's committed version and fails the compare.

`version` is exposed on every task response; a missing `expectedVersion` is a `400`. This is covered by a deterministic race test (an in-flight concurrent transaction holds the row while a second write with the now-stale version is attempted).

### 4. 404 vs 403 — don't leak existence

A worker reading **another worker's task by id** gets `404 TASK_NOT_FOUND` (not `403`), so the API doesn't reveal that the task exists. Pure role gates (e.g. a worker calling a manager-only list) return `403 FORBIDDEN_ROLE`.

Existence-hiding applies to **reads** (discovery). Mutations by a non-assignee return `403`: a caller can only mutate with a valid task id *and* its current `version`, so at that point existence is not the secret being protected — the actionable feedback ("you are not allowed to do this") is.

### 5. `resend` is the one place email failure *is* an error

Unlike assignment, the resend endpoint's *sole purpose* is delivery. On success it returns `200` with the `SENT` notification; if delivery fails again it persists the `FAILED` trace and returns `502 EMAIL_DELIVERY_FAILED`. This asymmetry is intentional and matches the semantics of each operation.

---

## Error contract

Consistent shape via a global exception filter:

```json
{
  "error": {
    "code": "INVALID_STATUS_TRANSITION",
    "message": "Task cannot move from IN_PROGRESS to ASSIGNED.",
    "details": { "from": "IN_PROGRESS", "to": "ASSIGNED" },
    "requestId": "..."
  }
}
```

HTTP mapping: `400` invalid payload · `401` no valid user · `403` authenticated but forbidden (role/ownership) · `404` not found (incl. a worker reading another's task) · `409` business-rule/transition conflict + concurrency · `502` a resend that fails delivery again.

Codes include: `AUTH_REQUIRED`, `INVALID_ACTOR`, `FORBIDDEN_ROLE`, `TASK_NOT_FOUND`, `USER_NOT_FOUND`, `ASSIGNEE_MUST_BE_WORKER`, `TASK_ALREADY_COMPLETED`, `TASK_IN_PROGRESS_CANNOT_BE_REASSIGNED`, `INVALID_STATUS_TRANSITION`, `CONCURRENT_UPDATE`, `REOPEN_REASON_REQUIRED`, `NOTHING_TO_REOPEN`, `NOTIFICATION_NOT_FOUND`, `NOTIFICATION_ALREADY_SENT`, `EMAIL_DELIVERY_FAILED`, `VALIDATION_ERROR`.

---

## Email & notifications

- **Runtime uses real SMTP** via Nodemailer — never a mock or a log line. `.env` points at Mailpit by default (`SMTP_HOST=localhost`, `SMTP_PORT=1025`), so assignment emails are delivered and visible at **http://localhost:8025**.
- Mailpit is a **real SMTP server**; it just doesn't relay to the internet, which makes local review reproducible without external credentials. To deliver to a real external inbox, change the `SMTP_*` variables — no code change.
- **Tests** inject an in-memory fake `EmailSender` (a genuine test double). The runtime never uses it.

---

## Traceability & observability

- **Domain observability (the core feature):** `GET /tasks/:id/events` and `GET /tasks/:id/notifications` expose the full audit trail and notification history over the API, not just logs. This is the assessment's "Traceability" criterion.
- **Health/readiness:** `GET /health` (liveness) and `GET /health/ready` (pings Postgres — gating; checks SMTP best-effort as `up`/`degraded`, non-gating).
- **Request correlation:** every response carries an `X-Request-Id` header — echoed when the client sends one, generated by the server when it doesn't. Error bodies include the same `requestId`, and unhandled exceptions are logged with it, so a 500 in the logs can be matched to the exact failing request.
- **Failed sends are visible to operators, not just queryable:** a failed email dispatch persists `FAILED` + `failureReason` on the notification *and* emits a warning log with the notification/task ids — an aggregatable signal that doesn't require inspecting tasks one by one.

---

## Testing

```bash
npm test          # unit: TaskTransitionPolicy, TaskPermissionPolicy, Task entity behavior, NotificationService, senders, health
npm run test:e2e  # e2e (Supertest): auth, create/list, assign + notifications, status, reopen, reads, resend, concurrency, health
```

Unit tests cover the state machine, permissions, and the never-fail-on-email behavior. e2e tests cover the critical paths, including a stale-`expectedVersion` write returning `409 CONCURRENT_UPDATE`, a deterministic true-race test where a write that lost to an in-flight concurrent update maps to `CONCURRENT_UPDATE` without landing, and an email failure that still returns `200` with `notification.status = FAILED`. e2e injects the fake `EmailSender`; the runtime path still uses real SMTP.

---

## curl walkthrough

```bash
MANAGER=11111111-1111-1111-1111-111111111111
NOAH=22222222-2222-2222-2222-222222222222
BASE=http://localhost:3000/api/v1

# Create a task (manager) -> returns { id, status: "UNASSIGNED", version: 1, ... }
curl -s -X POST "$BASE/tasks" \
  -H "X-User-Id: $MANAGER" -H 'Content-Type: application/json' \
  -d '{"title":"Inspect roof on 42 Maple Street","description":"Aerial roof report."}'

# Assign it to Noah (manager). Use the id + version from the create response.
curl -s -X POST "$BASE/tasks/<TASK_ID>/assignment" \
  -H "X-User-Id: $MANAGER" -H 'Content-Type: application/json' \
  -d '{"assigneeId":"'"$NOAH"'","expectedVersion":1}'
# -> 200 { task: { status: "ASSIGNED", version: 2, ... }, notification: { status: "SENT", ... } }
# The email is now visible at http://localhost:8025

# Noah sees it in his queue
curl -s "$BASE/tasks/my-queue" -H "X-User-Id: $NOAH"

# Noah starts it, then completes it (version increments each time)
curl -s -X PATCH "$BASE/tasks/<TASK_ID>/status" \
  -H "X-User-Id: $NOAH" -H 'Content-Type: application/json' \
  -d '{"status":"IN_PROGRESS","expectedVersion":2}'
curl -s -X PATCH "$BASE/tasks/<TASK_ID>/status" \
  -H "X-User-Id: $NOAH" -H 'Content-Type: application/json' \
  -d '{"status":"COMPLETED","expectedVersion":3}'

# Manager reopens with a reason (COMPLETED -> ASSIGNED, clears completedAt)
curl -s -X POST "$BASE/tasks/<TASK_ID>/reopen" \
  -H "X-User-Id: $MANAGER" -H 'Content-Type: application/json' \
  -d '{"reason":"The attached report was incomplete.","expectedVersion":4}'

# Inspect the audit trail and notifications
curl -s "$BASE/tasks/<TASK_ID>/events" -H "X-User-Id: $MANAGER"
curl -s "$BASE/tasks/<TASK_ID>/notifications" -H "X-User-Id: $MANAGER"
```

The seeded example tasks are also there to inspect immediately after `npm run seed` (one each of `UNASSIGNED`, `ASSIGNED`, `IN_PROGRESS`, `COMPLETED`, with events and `SENT` notifications).

---

## Interpretation & assumptions

- Users already exist and identity is external — hence the seed + `X-User-Id` header instead of auth.
- Managers manage work but do **not** do the work for a worker (a manager cannot mark progress on someone's task).
- Workers only see and advance their own queue.
- Tasks can exist without an assignee (`UNASSIGNED`).
- Assignment triggers a real email and is recorded; a delivery failure does not undo the assignment.
- Tasks are only assigned to `WORKER`s — assigning to a manager is rejected.
- Workers only advance the workflow; the sole backward move is manager-only `reopen`, requires a reason, and is audited.
- `IN_PROGRESS`/`COMPLETED` tasks are not reassigned directly — reopen first, then reassign.
- No multi-company tenancy and no full auth, by scope.

---

## Reflections

**1. How did you interpret the scenario? What assumptions did you make?**
As an internal system of record for a team's work items where the important questions are about *ownership, state, and notification*, not about doing the work itself. Identity is external, so I simulated the actor with `X-User-Id` + seeded users. The prompt's language drove two concrete rules: "works on it, and eventually finishes it" became a mandatory `IN_PROGRESS` step (no `ASSIGNED → COMPLETED` shortcut), and "shouldn't bounce backward without a good reason" became a single manager-only `reopen` transition that *requires* an auditable reason. See [Interpretation & assumptions](#interpretation--assumptions).

**2. What were the most important design decisions, and why?**
(a) Business rules live on the domain entity and in policies, not controllers, so they're testable and hard to bypass. (b) Email is decoupled from the success of assignment — persist inside a transaction, dispatch after commit, and report delivery as `notification.status` (a failed send never fails the assignment). (c) Optimistic locking with a required `expectedVersion` on every mutation, so concurrent updates get a clear `409 CONCURRENT_UPDATE` instead of a silent last-write-wins. (d) `404` (not `403`) when a worker reads another's task, to avoid leaking existence.

**3. How did you handle assignments and notifications?**
Assignment validates the rules (manager acting, active worker assignee, task in `UNASSIGNED`/`ASSIGNED`), then, in one transaction, persists the assignment + a `TaskEvent` (`ASSIGNED`/`REASSIGNED`) + an `AssignmentNotification(PENDING)`. After commit it attempts a real SMTP send and marks the notification `SENT` or `FAILED`. The status travels back in the response, the history is queryable via `GET /tasks/:id/notifications`, and a manager-only `resend` endpoint recovers `FAILED`/`PENDING` ones.

**4. How would you evolve this if the team or workload grew?**
Move the email to a real outbox + background worker with idempotent retries and backoff (the current in-process PENDING→dispatch shape is already outbox-shaped, so this is incremental). Add real auth (JWT/OIDC), idempotency keys on assignment, cursor pagination, and technical observability (metrics/tracing/APM). The `TaskEvent` trail already provides the raw data for business metrics like lead time and stuck-task detection.

**5. What trade-offs did you make given the timebox?**
Simulated auth instead of a real identity provider; a synchronous send with a manual resend instead of a background retry worker; optimistic locking (cheap, high value for correctness) instead of heavier concurrency controls; a focused audit trail instead of full event sourcing; and tests concentrated on business rules, permissions, and concurrency rather than exhaustive coverage. I prioritized a correct, traceable, well-tested core workflow over breadth.

**6. What would you add or change before production?**
See [What I'd add before production](#what-id-add-before-production).

---

## What I'd add before production

- Real authentication (JWT/OIDC) integrated with the identity provider.
- Outbox table + background retry worker (idempotent, with backoff) for email.
- Idempotency keys on the assignment endpoint.
- Rate limiting, structured-log aggregation, metrics/tracing/APM, and alerting.
- A separate test database for e2e (currently e2e runs against the dev database and cleans up its own rows).
- Cursor-based pagination and full-text search if volume grows; versioned email templates.

---

## AI usage disclosure

AI tools (Claude Code) were used to accelerate this build: scaffolding modules, drafting DTOs/mappers/tests, and generating boilerplate. The design decisions are my own and were reviewed and corrected by hand — specifically the state machine (mandatory `IN_PROGRESS`, manager-only `reopen`), the "email failure never fails assignment" flow, the permission model and the `404`-vs-`403` existence-hiding rule, the mandatory `expectedVersion` optimistic locking, and the `resend` `502` asymmetry. The work was committed in small, atomic, per-feature commits so the reasoning is auditable commit by commit.
