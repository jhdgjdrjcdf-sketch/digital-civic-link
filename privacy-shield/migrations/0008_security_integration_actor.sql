ALTER TABLE security_integration_events
ADD COLUMN IF NOT EXISTS actor_id UUID;

CREATE INDEX IF NOT EXISTS
    idx_security_integration_actor
ON security_integration_events(actor_id, created_at DESC);