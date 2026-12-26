# CNC Package Validation Report — Improved Drop-in

## Repository alignment

- Target repository: `jhdgjdrjcdf-sketch/digital-civic-link`
- Target branch: `lovable-sync-1793839517`
- Branch snapshot inspected: `cb033f962a4d392a1dbd6163db3e4740d505e11d`
- Existing application stack confirmed from the repository: React 19, TypeScript, TanStack Router, Supabase.
- Existing membership schema confirmed: `membership_cards.membership_request_id` joins to `membership_requests.id`; the governorate is `membership_requests.governorate`.
- Existing role source confirmed: `public.user_roles` and the existing application role model.

## Changes included in this improved package

- Added the additive follow-up migration `20261226020000_cnc_hardening.sql`; the original base migration is preserved.
- Hardened server-side campaign authorization. Academy managers are limited to Academy students/instructors and cannot use arbitrary specific-user UUIDs.
- Campaign visibility and cancellation now follow category/audience permissions instead of allowing every notification manager to view or cancel every campaign.
- Revoked direct authenticated reads of `notification_campaign_recipients`; admin analytics should use aggregate campaign fields.
- Updated audience preview and estimated recipient calculation to apply the same category preference rule as in-app dispatch.
- Added an optional/mandatory event class. Mandatory events are restricted to security category and super/content administrators; mandatory events bypass the optional category preference.
- Changed new-member semantics to active membership cards issued in the selected window (`membership_cards.issued_at`). Student audience includes `enrolled`, `in_progress`, and `completed` enrollment states.
- Replaced full-campaign synchronous dispatch with persisted UUID keyset batches of up to 250 IDs. One dispatcher RPC processes up to 20 campaign batches, with `FOR UPDATE SKIP LOCKED`, and workers resume campaigns left in `sending`.
- Added initial source-audience caps (10,000 specialist / 50,000 super-content admin) and a 1,000 UUID cap for direct targeting.
- Fixed inbox read-before-navigation ordering and same-origin URL validation; unread badge uses an exact count while the list remains latest 30.
- Replaced the `SupabaseClient<any>` escape hatch with a local typed CNC schema until full repository Supabase types can be regenerated after migration.
- Added Python scheduler readiness via a read-only RPC, validated dispatch result parsing, exponential backoff and jitter. Rust worker also has bounded backoff, response validation and graceful Ctrl-C shutdown.
- Added an explicit admin-navigation patch note rather than overwriting the host repository's `AdminNavigation.tsx` without its current file.

## Checks actually performed in this package workspace

| Check | Result |
|---|---|
| `scripts/validate_package.py` | Passed; 13 required package paths and secret-placeholder checks. |
| Python `py_compile` | Passed for worker, tests and validation scripts. |
| Python worker unit tests | Passed: 7 tests. |
| Static migration/UI contract tests | Passed: 14 tests. These inspect source contracts and are not PostgreSQL execution tests. |
| TypeScript/TSX `transpileModule` syntax pass | Passed for all six CNC `.ts`/`.tsx` files. This is syntax transpilation only, not project type-checking. |
| ZIP integrity | Passed: final archive was checked with `unzip -t` after creation. |

## Checks not performed / deployment gates

- **SQL migration execution was not performed.** No PostgreSQL/Supabase CLI or database connection was available in this workspace. The two migrations must be applied in order to a development/staging database and verified before production.
- **PostgreSQL parser-level validation was not available.** The static migration contract tests do not prove SQL syntax or runtime behavior.
- **Full project TypeScript type-check and `bun run build` were not run** because this workspace contains the CNC drop-in, not the complete host repository and its installed dependencies.
- **Rust compilation (`cargo check` / release build) was not run** because Cargo was unavailable.
- RLS/pgTAP authorization tests, multi-worker concurrency tests, database-load benchmarks, and live worker-to-Supabase integration tests remain outstanding.
- Web Push and Firebase Cloud Messaging have not been implemented or tested.

## Operational limitations to understand

- Apply `20261226010000_civic_notification_center.sql` first, then `20261226020000_cnc_hardening.sql` on staging.
- Run **one scheduler implementation only**: Python or Rust, not both. Campaigns larger than the initial 250-recipient batch remain in `sending` until the worker resumes them; scheduled campaigns also require the worker.
- The dispatcher re-evaluates the source audience for each batch rather than freezing a point-in-time recipient snapshot. Membership, role or enrollment changes during a running campaign can therefore affect later batches. For high-stakes, very large broadcasts, implement a staged immutable audience snapshot before production.
- `delivered` means an in-app notification row was committed; it does not mean a web/mobile Push was received.
- Course-specific segmentation, user-name/member-number picker, per-recipient retries/dead-letter queue, two-person approval, event automation, recurring campaigns, full template editor, A/B testing and Web Push/FCM remain out of scope for this drop-in iteration.
- Add the navigation item from `docs/ADMIN_NAVIGATION_PATCH.md` in the host repository after inspecting its current `AdminNavigation.tsx` and module registration; the host file is intentionally not replaced by this package.

## Recommended merge sequence

1. Create a backup commit or feature branch from `lovable-sync-1793839517`.
2. Merge the package files into the repository without overwriting unrelated host files.
3. Apply both migrations to a staging Supabase project in order.
4. Test RLS and RPC permissions with each admin role and a normal member account, especially category visibility, cancel scope, Academy targeting, mandatory security, preferences and dispatch recovery.
5. Regenerate the repository Supabase `Database` types and reconcile the local CNC schema type.
6. Run the full repository's dependency install, type-check, `bun run build`, and route generation.
7. Deploy exactly one scheduler worker and verify `/health/ready` (Python) or worker logs (Rust).
8. Only then merge and deploy to production.
