# 06 — Database and Data Model Specification

## 1. General conventions

- PostgreSQL relational database.
- Prisma schema and migrations.
- UUID/CUID identifiers consistently chosen by implementation.
- `createdAt`, `updatedAt` on mutable entities.
- UTC timestamps.
- Explicit currency code (ISO 4217) for monetary values.
- Explicit timezone identifier (IANA) for user/workspace calendar preferences.
- Soft deletion only where recovery/audit requirements justify it.
- Workspace-scoped records include `workspaceId`.
- Private records also include or derive an owner and enforce access.
- Foreign keys and indexes are required.
- Use decimal types for money; never floating-point arithmetic for financial amounts.

## 2. Identity and workspace entities

### User
- id
- email (unique, normalized)
- name
- image
- emailVerifiedAt
- createdAt
- updatedAt
- status

### UserProfile
- userId
- displayName
- locale
- timezone
- dateFormat
- timeFormat
- weekStart
- avatar metadata

### Workspace
- id
- name
- slug (unique where appropriate)
- type: PERSONAL | SHARED
- ownerUserId
- createdAt
- updatedAt

### WorkspaceMember
- workspaceId
- userId
- role: OWNER | ADMIN | MEMBER | VIEWER
- status
- joinedAt

### UserPreference
- userId
- key or typed preference fields
- value
- updatedAt

## 3. Productivity entities

### Task
- id, workspaceId, createdByUserId
- title, description
- status: INBOX | TODO | IN_PROGRESS | BLOCKED | DONE | CANCELLED
- priority: LOW | MEDIUM | HIGH | URGENT
- dueAt, startAt, completedAt
- recurrenceRule (nullable)
- parentTaskId (nullable)
- goalId (nullable)
- sortOrder
- archivedAt, createdAt, updatedAt

### Goal
- id, workspaceId, createdByUserId
- title, description, category
- status: NOT_STARTED | ACTIVE | PAUSED | COMPLETED | ARCHIVED
- targetDate, startedAt, completedAt
- progressMode and optional target/current values
- createdAt, updatedAt

### Milestone
- id, goalId, title, description
- dueAt, completedAt, sortOrder, status

### Habit
- id, workspaceId, title, description
- frequency configuration
- startDate, endDate
- reminder configuration
- archivedAt

### HabitEntry
- id, habitId, localDate
- status: COMPLETED | SKIPPED | MISSED (missed may be derived)
- note
- unique habitId + localDate

## 4. Schedule entities

### CalendarEvent
- id, workspaceId, createdByUserId
- title, description, location
- startAt, endAt, timezone
- isAllDay
- recurrenceRule
- source: NEXUS | INTEGRATION
- externalProviderId (nullable)
- status
- createdAt, updatedAt

### Reminder
- id, workspaceId, userId
- title, body, dueAt, timezone
- relatedEntityType, relatedEntityId
- channel preferences
- status: PENDING | SENT | SNOOZED | DISMISSED
- idempotency key

## 5. Finance entities

### FinancialAccount
- id, workspaceId, ownerUserId
- name, type, currency
- openingBalance (Decimal)
- isArchived

### Transaction
- id, workspaceId, ownerUserId, accountId (nullable)
- type: INCOME | EXPENSE | TRANSFER
- amount (Decimal, positive magnitude)
- currency
- categoryId
- merchant, description
- occurredAt
- source: MANUAL | CSV | OCR | INTEGRATION
- importBatchId
- createdAt, updatedAt

### FinanceCategory
- id, workspaceId
- name, type, icon, colour
- isSystem

### Budget
- id, workspaceId, categoryId (nullable)
- name, amount (Decimal), currency
- period: WEEKLY | MONTHLY | YEARLY | CUSTOM
- startDate, endDate
- alertThreshold

### Subscription
- id, workspaceId, ownerUserId
- name, amount (Decimal), currency
- billingFrequency
- nextBillingAt
- categoryId
- status
- cancellationUrl (optional, user-supplied/verified)
- reminder settings

### SavingsGoal
- id, workspaceId, title
- targetAmount, currentAmount (Decimal), currency
- targetDate, status

## 6. Knowledge and files

### Folder
- id, workspaceId, parentFolderId
- name, ownerUserId
- createdAt, updatedAt

### Note
- id, workspaceId, ownerUserId, folderId
- title, content (editor format)
- plainTextIndex
- isPinned, archivedAt
- createdAt, updatedAt

### Document
- id, workspaceId, ownerUserId, folderId
- originalName, mimeType, sizeBytes
- storageKey, checksum
- processingStatus
- extractedTextStatus
- createdAt, updatedAt

### Tag and entity-tag join tables
- Tag: id, workspaceId, name
- NoteTag: noteId, tagId
- DocumentTag: documentId, tagId

## 7. AI and agent entities

### AIConversation
- id, workspaceId, userId
- title, status
- createdAt, updatedAt

### AIMessage
- id, conversationId
- role: USER | ASSISTANT | TOOL
- content
- provider/model metadata
- token usage
- createdAt

### Memory
- id, userId, workspaceId (nullable)
- type: PROFILE | CONTEXT | EPISODIC
- content
- source references
- confidence/relevance metadata
- status: ACTIVE | ARCHIVED | DELETED
- createdAt, updatedAt, expiresAt (nullable)

### MemoryEmbedding
- memoryId
- vector embedding
- embedding model/version
- indexedAt

### AgentRun
- id, userId, workspaceId
- requestText
- status: PLANNING | AWAITING_APPROVAL | RUNNING | PAUSED | SUCCEEDED | FAILED | CANCELLED
- riskLevel
- startedAt, completedAt

### AgentStep
- id, agentRunId
- sequence
- toolName
- input summary (redacted)
- output summary (redacted)
- status
- approvalRequired
- startedAt, completedAt
- errorCode

### Approval
- id, agentRunId, stepId
- requestedByUserId
- decision: PENDING | APPROVED | REJECTED | EXPIRED
- summary, risk explanation
- decidedAt, expiresAt

## 8. Workflow entities

- Workflow: owner/workspace, name, description, enabled, version.
- WorkflowTrigger: workflowId, triggerType, config.
- WorkflowStep: workflowId, sequence, stepType, config, failurePolicy.
- WorkflowRun: workflowId, status, idempotencyKey, timestamps.
- WorkflowStepRun: workflowRunId, stepId, status, input/output summaries, error.
- WorkflowApproval: run/step, approval status and expiry.

## 9. Integrations and notifications

### IntegrationConnection
- id, userId, workspaceId
- provider
- encrypted credential reference/token
- scopes
- status
- expiresAt
- lastSyncedAt
- syncCursor
- createdAt, updatedAt

### Notification
- id, userId, workspaceId
- type, title, body
- related entity reference
- readAt, dismissedAt
- createdAt

### ActivityEvent / AuditLog
- actor, workspace, action, entity type/id, timestamp
- result and metadata with sensitive values redacted
- AuditLog is append-only for security-sensitive events.

## 10. Extended module entities

### Shopping
- ShoppingList, ShoppingListItem, WishlistItem, ProductWatch, ProductPriceObservation, WarrantyRecord, ReturnReminder.
- Store provider/source and observation timestamp for external product information.

### Travel
- Trip, TripMember, ItineraryItem, PlaceReference, TravelDocumentReference, PackingList, PackingListItem, TripExpenseReference.
- Do not store payment credentials.

### Household
- HouseholdGroup or shared Workspace, HouseholdTask, GroceryList, GroceryItem, MaintenanceRecord, HouseholdBill.

### Life Admin
- ImportantDocumentRecord (metadata and secure file reference), Obligation, RenewalRecord, DeadlineRule.

### Learning
- LearningPlan, Course, LearningResource, StudySession, Flashcard, FlashcardReview, Quiz, QuizAttempt.

### Wellness
- WellnessEntry, Workout, WellnessGoal, AppointmentReminder.
- Keep health/wellness records private and apply appropriate data minimization.

### Communication
- Contact, CommunicationThreadReference, FollowUp, DraftReference.
- Avoid copying entire connected inboxes unless user enables that data scope.

### Create
- GeneratedArtifact, ArtifactVersion, ExportJob.
- File bytes reside in object storage.

### Billing
- Plan, BillingSubscription, UsageRecord, InvoiceReference, Entitlement.

## 11. Indexing and constraints

Add indexes for:
- workspaceId + createdAt
- workspaceId + status + dueAt
- userId + createdAt
- event startAt/endAt
- transaction occurredAt and categoryId
- note/document search fields
- notification userId + readAt + createdAt
- integration provider + userId
- workflow status and next execution time

Add unique constraints for normalized user email, workspace membership, habit/date entry, provider external IDs where applicable, idempotency keys and import deduplication keys.

## 12. Data retention and deletion

- Define retention by data class.
- Support user export.
- Support account deletion with a documented cascade/anonymization policy.
- Revoke integration tokens on disconnect.
- Delete associated stored files and embeddings when their source is deleted, subject to retention/legal requirements.
- Do not leave orphaned vectors or search indexes.
