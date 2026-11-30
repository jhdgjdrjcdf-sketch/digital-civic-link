
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS membership_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN (
            'pending',
            'active',
            'suspended',
            'revoked'
        )),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS identity_vault (
    membership_id UUID PRIMARY KEY
        REFERENCES membership_records(id)
        ON DELETE CASCADE,

    encrypted_data BYTEA NOT NULL,
    encrypted_data_key BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS privacy_admins (
    user_id UUID PRIMARY KEY,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS verification_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    membership_id UUID NOT NULL
        REFERENCES membership_records(id)
        ON DELETE CASCADE,

    token_hash BYTEA NOT NULL UNIQUE,
    revoked BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS privacy_audit (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID,
    event_type TEXT NOT NULL,
    record_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_membership_status
ON membership_records(status);

CREATE INDEX IF NOT EXISTS idx_verification_hash
ON verification_tokens(token_hash);

CREATE INDEX IF NOT EXISTS idx_audit_created
ON privacy_audit(created_at);
