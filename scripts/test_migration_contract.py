"""Fast static contract checks; these are not a substitute for PostgreSQL/RLS tests."""
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
SQL = (ROOT / "supabase/migrations/20261226020000_cnc_hardening.sql").read_text(encoding="utf-8").lower()
UI = (ROOT / "src/components/admin/notifications/NotificationCenter.tsx").read_text(encoding="utf-8")
INBOX = (ROOT / "src/components/admin/notifications/NotificationInbox.tsx").read_text(encoding="utf-8")


class MigrationContractTests(unittest.TestCase):
    def test_academy_manager_cannot_use_specific_user_audience(self):
        self.assertIn("p_audience_type in ('students', 'instructors')", SQL)
        self.assertIn("cnc_campaign_creator_is_authorized", SQL)
        self.assertNotIn("p_audience_type in ('students', 'instructors', 'specific_users')", SQL)

    def test_preview_and_dispatch_share_preference_eligibility(self):
        self.assertIn("cnc_resolve_eligible_audience_internal", SQL)
        self.assertIn("p_category", SQL)
        self.assertIn("pref.in_app_enabled = false", SQL)

    def test_dispatch_is_keyset_batched_and_skip_locked(self):
        self.assertIn("recipient_cursor", SQL)
        self.assertIn("for update skip locked", SQL)
        self.assertIn("limit v_limit", SQL)

    def test_recipients_are_not_readable_by_general_authenticated_roles(self):
        self.assertIn("revoke select on public.notification_campaign_recipients from authenticated", SQL)
        self.assertIn('drop policy if exists "cnc admins read recipients"', SQL)

    def test_new_member_date_uses_card_issue_time(self):
        self.assertIn("mc.issued_at", SQL)

    def test_scheduled_campaign_rechecks_creator_role_at_dispatch(self):
        self.assertIn("campaign creator no longer has permission", SQL)
        self.assertIn("campaign_blocked_authorization_changed", SQL)

    def test_campaign_visibility_is_category_scoped(self):
        self.assertIn("cnc_can_manage_campaign_scope", SQL)
        self.assertIn("using ((select public.cnc_can_manage_campaign_scope(category, audience_type)))", SQL)

    def test_campaign_scope_helper_is_defined_before_rls_wrapper(self):
        helper = SQL.index("create or replace function public.cnc_campaign_creator_is_authorized")
        wrapper = SQL.index("create or replace function public.cnc_can_manage_campaign_scope")
        policy = SQL.index('create policy "cnc admins read campaigns"')
        self.assertLess(helper, wrapper)
        self.assertLess(wrapper, policy)

    def test_campaign_cancellation_checks_category_scope(self):
        self.assertIn("your role cannot manage this campaign", SQL)
        self.assertIn("auth.uid(), v_campaign.category, v_campaign.audience_type", SQL)

    def test_eventual_batch_work_is_capped_for_each_dispatch_rpc(self):
        self.assertIn("limit 20", SQL)
        self.assertIn("limit v_limit", SQL)

    def test_read_before_navigation(self):
        self.assertIn("const markedRead = await markRead(item)", INBOX)
        self.assertNotIn("void markRead(item); if (item.action_url)", INBOX)

    def test_preview_receives_category_and_event_class(self):
        self.assertIn("p_category: category", UI)
        self.assertIn("p_event_class: eventClass", UI)

    def test_mandatory_security_events_bypass_optional_preferences(self):
        self.assertIn("where p_event_class = 'mandatory'", SQL)
        self.assertIn("p_category <> 'security'", SQL)

    def test_specific_user_batch_validates_json_type_before_array_length(self):
        block_start = SQL.index("elsif p_audience_type = 'specific_users'", SQL.index("cnc_resolve_audience_batch_internal"))
        block_end = SQL.index("elsif p_audience_type = 'governorate'", block_start)
        block = SQL[block_start:block_end]
        self.assertLess(block.index("jsonb_typeof"), block.index("jsonb_array_length"))
        self.assertNotIn("jsonb_typeof(coalesce(p_filters->'user_ids', '[]'::jsonb)) <> 'array'\n       or jsonb_array_length", block)


if __name__ == "__main__":
    unittest.main()
