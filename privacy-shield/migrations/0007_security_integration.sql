
CREATE TABLE IF NOT EXISTS security_integration_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    section TEXT NOT NULL CHECK (
        section IN (
            'membership',
            'academy',
            'news',
            'offices',
            'polls',
            'admin_panel'
        )
    ),

    action TEXT NOT NULL CHECK (
        action IN (
            'login_failed',
            'permission_changed',
            'record_created',
            'record_updated',
            'record_deleted',
            'privileged_action'
        )
    ),

    risk_level TEXT NOT NULL CHECK (
        risk_level IN ('low', 'medium', 'high', 'critical')
    ),

    summary TEXT NOT NULL CHECK (
        char_length(summary) BETWEEN 1 AND 160
    ),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS
    idx_security_integration_section
ON security_integration_events(section, created_at DESC);

CREATE INDEX IF NOT EXISTS
    idx_security_integration_risk
ON security_integration_events(risk_level, created_at DESC);

ALTER TABLE security_integration_events
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE security_integration_events
FROM PUBLIC, anon, authenticated;
