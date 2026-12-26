# CNC Architecture and Operational Boundaries

## Project alignment

The integration targets `lovable-sync-1793839517` and the existing React + TypeScript + TanStack Router + Supabase application. It does not introduce a parallel administration frontend.

## Runtime flow

1. The admin UI calls `cnc_preview_audience` with audience type, filters, category, and event class. The preview applies the same category preference rule as delivery.
2. The UI calls `cnc_create_campaign`. The database enforces role/category/audience authorization, input bounds, audience caps, and mandatory-security restrictions.
3. Immediate campaigns begin with a 250-recipient batch. Scheduled and remaining `sending` batches are resumed by the single configured scheduler.
4. `cnc_dispatch_campaign_internal` locks a campaign row with `FOR UPDATE SKIP LOCKED`, resolves the next ordered UUID batch, records per-recipient results, advances `recipient_cursor`, and commits the transaction.
5. The scheduler calls `cnc_dispatch_due_campaigns` and processes up to 20 campaign batches per RPC invocation (up to 5,000 recipient IDs when all batches are full). A later poll resumes campaigns still in `sending`.
6. User inbox queries and updates are limited by RLS to the authenticated user's own rows. Read counts are computed separately from the latest-30 list.

## Authorization and privacy

- Super/content administrators can manage all supported campaign categories and audiences.
- News editors and event managers are restricted to their own category and broad civic audiences.
- Academy managers are restricted to `students` and `instructors`; arbitrary `specific_users` UUIDs are rejected server-side.
- A selected UUID audience is limited to 1,000 entries. The initial audience caps are 10,000 for specialist managers and 50,000 for super/content administrators; tune these only after staging load tests.
- Campaign visibility and cancellation are limited by the caller's permitted category/audience scope; super/content administrators retain global access.
- General notification managers do not receive direct `SELECT` access to the recipient table. Campaign-level counts remain available. Stable admin RLS helper calls use scalar subqueries.
- Mandatory event class is reserved for `security` category campaigns created by super/content administrators. Mandatory events bypass optional category preferences; other security-category messages remain user-controllable.
- Service-role credentials remain in a server-only worker environment.

## Audience semantics

- `new_members` means active members whose membership card `issued_at` timestamp is within the selected day window. It does not mean recent application requests.
- `students` currently includes enrollment states `enrolled`, `in_progress`, and `completed`. Course-specific filters are not yet part of this drop-in release.
- Governorate remains sourced from `membership_requests.governorate` through `membership_cards.membership_request_id`; no duplicate geographic field is introduced.

## Delivery semantics and scale

The active delivery channel is persistent in-app delivery. `delivered` means the database notification row was created; it does not prove that a browser or mobile push arrived. Campaign batches contain at most 250 user IDs. Campaigns with more eligible recipients remain `sending` until the scheduler finishes later batches. `recipient_count` and `delivered_count` are updated after each batch.

Recipient IDs are processed in ascending UUID order using a persisted cursor. The audience source is re-evaluated for each batch, so membership/role/enrollment changes while a campaign is running may change later-batch eligibility. For strict point-in-time recipient snapshots, introduce a dedicated staged audience materialization workflow before production use at high scale.

## Scheduler choice

Use only one worker: Python FastAPI/httpx or Rust reqwest/Tokio. Both invoke the same database RPC. The Python `/health/ready` endpoint calls a read-only health RPC; it does not trigger dispatch.

## Explicitly not implemented

Browser Web Push, Firebase Cloud Messaging, provider credentials, delivery receipts, dead-letter storage, automation triggers, recurring campaigns, templates editor, and approval workflow remain future capabilities. Push-subscription table rows are not an active delivery mechanism.
