
-- Security incident management.
-- Each incident is linked to one existing security alert.

CREATE TABLE IF NOT EXISTS security_incidents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    source_alert_id UUID NOT NULL UNIQUE
        REFERENCES security_alerts(id) ON DELETE RESTRICT,

    severity TEXT NOT NULL
        CHECK (severity IN ('high', 'critical')),

    title TEXT NOT NULL
        CHECK (char_length(title) BETWEEN 1 AND 120),

    description TEXT NOT NULL
        CHECK (char_length(description) BETWEEN 1 AND 500),

    status TEXT NOT NULL DEFAULT 'open'
        CHECK (
            status IN (
                'open',
                'investigating',
                'contained',
                'resolved',
                'false_positive'
            )
        ),

    resolution_summary TEXT
        CHECK (
            resolution_summary IS NULL
            OR char_length(resolution_summary) <= 1000
        ),

    created_by UUID NOT NULL,
    updated_by UUID NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_security_incidents_status
ON security_incidents(status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_security_incidents_created
ON security_incidents(created_at DESC);

ALTER TABLE security_incidents ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE security_incidents
FROM PUBLIC, anon, authenticated;
