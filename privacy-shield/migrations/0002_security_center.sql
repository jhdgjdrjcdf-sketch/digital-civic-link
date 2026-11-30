
CREATE TABLE IF NOT EXISTS security_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    event_type TEXT NOT NULL CHECK (
        event_type IN (
            'honeypot_probe',
            'auth_failure',
            'admin_access_denied',
            'rate_limit_triggered'
        )
    ),

    risk_level TEXT NOT NULL CHECK (
        risk_level IN (
            'low',
            'medium',
            'high',
            'critical'
        )
    ),

    summary TEXT NOT NULL
        CHECK (char_length(summary) <= 160),

    acknowledged_at TIMESTAMPTZ DEFAULT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS
    idx_security_events_created
ON security_events(created_at DESC);

CREATE INDEX IF NOT EXISTS
    idx_security_events_risk
ON security_events(risk_level, created_at DESC);

CREATE INDEX IF NOT EXISTS
    idx_security_events_type
ON security_events(event_type, created_at DESC);

ALTER TABLE security_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE security_events
FROM PUBLIC, anon, authenticated;
