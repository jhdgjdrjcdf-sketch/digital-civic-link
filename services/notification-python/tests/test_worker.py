import unittest
from unittest.mock import patch

import httpx

import main


class BackoffTests(unittest.TestCase):
    def test_first_failure_uses_poll_interval_with_jitter(self):
        self.assertEqual(main.calculate_backoff_seconds(1, 45, 900, 1.0), 45.0)

    def test_backoff_grows_and_is_capped(self):
        self.assertEqual(main.calculate_backoff_seconds(3, 45, 180, 1.0), 180.0)
        self.assertEqual(main.calculate_backoff_seconds(8, 45, 180, 1.0), 180.0)

    def test_jitter_is_bounded(self):
        self.assertEqual(main.calculate_backoff_seconds(2, 45, 900, 0.8), 72.0)
        self.assertEqual(main.calculate_backoff_seconds(2, 45, 900, 1.2), 108.0)

    def test_invalid_failure_count_does_not_reduce_delay_below_one(self):
        self.assertEqual(main.calculate_backoff_seconds(0, 45, 900, 0.0), 1.0)


class RpcTests(unittest.IsolatedAsyncioTestCase):
    async def test_dispatch_rpc_parses_non_negative_batch_count(self):
        calls = []

        def handler(request: httpx.Request) -> httpx.Response:
            calls.append(request)
            return httpx.Response(200, json=3)

        with patch.object(main, "SUPABASE_URL", "https://example.supabase.co"), patch.object(
            main, "SERVICE_ROLE_KEY", "server-only-test-placeholder"
        ):
            async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
                result = await main.dispatch_due_campaigns(client)

        self.assertEqual(result, 3)
        self.assertEqual(str(calls[0].url), "https://example.supabase.co/rest/v1/rpc/cnc_dispatch_due_campaigns")
        self.assertEqual(calls[0].headers["Authorization"], "Bearer server-only-test-placeholder")

    async def test_dispatch_rpc_rejects_unexpected_payload(self):
        def handler(_: httpx.Request) -> httpx.Response:
            return httpx.Response(200, json={"processed": 1})

        with patch.object(main, "SUPABASE_URL", "https://example.supabase.co"), patch.object(
            main, "SERVICE_ROLE_KEY", "server-only-test-placeholder"
        ):
            async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
                with self.assertRaises(ValueError):
                    await main.dispatch_due_campaigns(client)

    async def test_readiness_requires_positive_health_payload(self):
        def handler(_: httpx.Request) -> httpx.Response:
            return httpx.Response(200, json={"ok": True, "due_campaigns": 0})

        with patch.object(main, "SUPABASE_URL", "https://example.supabase.co"), patch.object(
            main, "SERVICE_ROLE_KEY", "server-only-test-placeholder"
        ):
            async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
                payload = await main.check_database_readiness(client)

        self.assertTrue(payload["ok"])


if __name__ == "__main__":
    unittest.main()
