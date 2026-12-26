from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
REQUIRED = [
    "src/routes/admin_.notifications.tsx",
    "src/components/admin/notifications/NotificationCenter.tsx",
    "src/components/admin/notifications/NotificationInbox.tsx",
    "src/components/admin/notifications/NotificationPreferences.tsx",
    "src/lib/notification-center/client.ts",
    "src/lib/notification-center/types.ts",
    "supabase/migrations/20261226010000_civic_notification_center.sql",
    "supabase/migrations/20261226020000_cnc_hardening.sql",
    "services/notification-python/main.py",
    "services/notification-python/tests/test_worker.py",
    "scripts/test_migration_contract.py",
    "services/notification-rust/Cargo.toml",
    "docs/ADMIN_NAVIGATION_PATCH.md",
]
missing = [item for item in REQUIRED if not (ROOT / item).is_file()]
if missing:
    print("Missing required files:", *missing, sep="\n- ")
    sys.exit(1)

base_migration = (ROOT / "supabase/migrations/20261226010000_civic_notification_center.sql").read_text(encoding="utf-8")
hardening = (ROOT / "supabase/migrations/20261226020000_cnc_hardening.sql").read_text(encoding="utf-8")
for token in [
    "membership_cards",
    "membership_requests",
    "mr.governorate",
    "cnc_preview_audience",
    "cnc_create_campaign",
    "cnc_dispatch_due_campaigns",
    "notification_campaign_recipients",
    "user_notifications",
]:
    if token not in base_migration:
        print("Missing base migration token:", token)
        sys.exit(1)

for token in [
    "cnc_assert_campaign_scope",
    "cnc_campaign_creator_is_authorized",
    "academy_manager",
    "cnc_resolve_eligible_audience_internal",
    "p_category",
    "recipient_cursor",
    "for update skip locked",
    "cnc_worker_health",
    "event_class",
    "revoke select on public.notification_campaign_recipients from authenticated",
    "mc.issued_at",
    "'enrolled', 'in_progress', 'completed'",
]:
    if token.lower() not in hardening.lower():
        print("Missing hardening migration token:", token)
        sys.exit(1)

client = (ROOT / "src/lib/notification-center/client.ts").read_text(encoding="utf-8")
if "SupabaseClient<any>" in client:
    print("The CNC client must not use SupabaseClient<any>.")
    sys.exit(1)

for path in ROOT.rglob("*"):
    if path.is_file() and path.name == ".env":
        print("Refusing package with a real .env file:", path.relative_to(ROOT))
        sys.exit(1)

# Example files must use placeholders, never real service-role values.
for path in ROOT.rglob(".env.example"):
    content = path.read_text(encoding="utf-8")
    if re.search(r"SUPABASE_SERVICE_ROLE_KEY=(?!YOUR_SERVER_ONLY_SERVICE_ROLE_KEY)[^\s]+", content):
        print("Unexpected non-placeholder service-role value in", path)
        sys.exit(1)

print(f"CNC package structural validation passed ({len(REQUIRED)} required paths).")
