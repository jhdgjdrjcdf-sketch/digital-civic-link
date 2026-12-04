-- DCL Privacy Shield private database schema.
-- Run only against a dedicated PostgreSQL database that is NOT exposed through Supabase Data API.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS privacy_admins (
    user_id UUID PRIMARY KEY,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS membership_records (
    id UUID PRIMARY KEY,
    owner_id UUID NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'active', 'rejected', 'suspended', 'revoked')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at TIMESTAMPTZ,
    reviewed_by UUID
);

-- One open/pending or active membership per Supabase user. Historical rejected/revoked rows remain.
CREATE UNIQUE INDEX IF NOT EXISTS membership_one_open_record_per_user
    ON membership_records(owner_id)
    WHERE status IN ('pending', 'active');
CREATE INDEX IF NOT EXISTS membership_records_status_created_idx
    ON membership_records(status, created_at DESC);
CREATE INDEX IF NOT EXISTS membership_records_owner_created_idx
    ON membership_records(owner_id, created_at DESC);

-- The only table containing identity data. Payload and data-encryption-key are ciphertext.
CREATE TABLE IF NOT EXISTS identity_vault (
    membership_id UUID PRIMARY KEY REFERENCES membership_records(id) ON DELETE CASCADE,
    encrypted_payload BYTEA NOT NULL,
    nonce BYTEA NOT NULL CHECK (octet_length(nonce) = 12),
    encrypted_data_key BYTEA NOT NULL,
    document_mime_type TEXT NOT NULL CHECK (document_mime_type IN ('image/jpeg', 'image/png')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ
);

-- Store only SHA-256 hashes of high-entropy random QR tokens; never store the token itself.
CREATE TABLE IF NOT EXISTS verification_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    membership_id UUID NOT NULL REFERENCES membership_records(id) ON DELETE CASCADE,
    token_hash BYTEA NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS verification_tokens_membership_idx
    ON verification_tokens(membership_id) WHERE revoked_at IS NULL;

-- Audit records deliberately exclude names, phone numbers, document contents, tokens and IP addresses.
CREATE TABLE IF NOT EXISTS privacy_audit_events (
    id BIGSERIAL PRIMARY KEY,
    actor_id UUID,
    membership_id UUID,
    event_type TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS privacy_audit_events_created_idx
    ON privacy_audit_events(created_at DESC);

CREATE TABLE IF NOT EXISTS privacy_security_events (
    id BIGSERIAL PRIMARY KEY,
    actor_id UUID,
    event_type TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS privacy_security_events_created_idx
    ON privacy_security_events(created_at DESC);

-- The runtime DB role should not own these tables. Grant only the required DML privileges.
-- Create a dedicated owner/migration role and a separate runtime role outside this migration.

-- After creating the restricted runtime role outside this migration, grant only the
-- privileges required by the service (replace the role name if different):
-- GRANT SELECT ON privacy_admins TO dcl_privacy_runtime;
-- GRANT SELECT, INSERT, UPDATE ON membership_records TO dcl_privacy_runtime;
-- GRANT SELECT, INSERT, UPDATE, DELETE ON identity_vault TO dcl_privacy_runtime;
-- GRANT SELECT, INSERT, UPDATE ON verification_tokens TO dcl_privacy_runtime;
-- GRANT SELECT, INSERT ON privacy_audit_events, privacy_security_events TO dcl_privacy_runtime;
-- GRANT USAGE, SELECT ON SEQUENCE privacy_audit_events_id_seq, privacy_security_events_id_seq TO dcl_privacy_runtime;
