
-- Administrative audit trail.
CREATE TABLE IF NOT EXISTS security_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID NOT NULL,
    action TEXT NOT NULL CHECK (char_length(action) <= 80),
    target_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_security_audit_created
ON security_audit_logs(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_security_audit_actor
ON security_audit_logs(actor_id, created_at DESC);

-- Alerts are linked to the event that triggered them.
CREATE TABLE IF NOT EXISTS security_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID NOT NULL UNIQUE
        REFERENCES security_events(id) ON DELETE CASCADE,
    severity TEXT NOT NULL CHECK (
        severity IN ('high', 'critical')
    ),
    title TEXT NOT NULL CHECK (char_length(title) <= 120),
    message TEXT NOT NULL CHECK (char_length(message) <= 240),
    acknowledged_at TIMESTAMPTZ DEFAULT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_security_alerts_created
ON security_alerts(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_security_alerts_pending
ON security_alerts(acknowledged_at, created_at DESC);

ALTER TABLE security_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_alerts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE security_audit_logs
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON TABLE security_alerts
FROM PUBLIC, anon, authenticated;
