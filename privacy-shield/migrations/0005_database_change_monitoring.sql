
-- Database change monitoring.
-- Stores metadata only: no row contents or sensitive values.

CREATE TABLE IF NOT EXISTS security_database_changes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    table_name TEXT NOT NULL
        CHECK (char_length(table_name) <= 80),

    operation TEXT NOT NULL
        CHECK (operation IN ('INSERT', 'UPDATE', 'DELETE')),

    target_id UUID,

    changed_columns TEXT[] NOT NULL DEFAULT '{}',

    database_role TEXT NOT NULL
        CHECK (char_length(database_role) <= 128),

    transaction_id BIGINT NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_security_db_changes_created
ON security_database_changes(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_security_db_changes_table
ON security_database_changes(table_name, created_at DESC);

ALTER TABLE security_database_changes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE security_database_changes
FROM PUBLIC, anon, authenticated;

-- Trigger function records metadata only, never old/new values.
CREATE OR REPLACE FUNCTION capture_security_database_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    old_data JSONB;
    new_data JSONB;
    row_identifier UUID;
    changed_columns TEXT[] := '{}';
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        old_data := to_jsonb(OLD);
    END IF;

    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        new_data := to_jsonb(NEW);
    END IF;

    IF TG_OP = 'UPDATE' THEN
        SELECT COALESCE(array_agg(n.key ORDER BY n.key), '{}')
        INTO changed_columns
        FROM jsonb_each(new_data) AS n(key, value)
        FULL OUTER JOIN jsonb_each(old_data) AS o(key, value)
            USING (key)
        WHERE n.value IS DISTINCT FROM o.value;

    ELSIF TG_OP = 'INSERT' THEN
        SELECT COALESCE(array_agg(keys.key ORDER BY keys.key), '{}')
        INTO changed_columns
        FROM jsonb_object_keys(new_data) AS keys(key);

    ELSE
        SELECT COALESCE(array_agg(keys.key ORDER BY keys.key), '{}')
        INTO changed_columns
        FROM jsonb_object_keys(old_data) AS keys(key);
    END IF;

    row_identifier := COALESCE(
        (new_data->>'id')::UUID,
        (new_data->>'user_id')::UUID,
        (old_data->>'id')::UUID,
        (old_data->>'user_id')::UUID
    );

    INSERT INTO public.security_database_changes (
        table_name,
        operation,
        target_id,
        changed_columns,
        database_role,
        transaction_id
    )
    VALUES (
        TG_TABLE_NAME,
        TG_OP,
        row_identifier,
        changed_columns,
        session_user,
        txid_current()
    );

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$$;

-- Attach monitoring to security and administration tables.
DROP TRIGGER IF EXISTS monitor_privacy_admins
ON privacy_admins;

CREATE TRIGGER monitor_privacy_admins
AFTER INSERT OR UPDATE OR DELETE ON privacy_admins
FOR EACH ROW EXECUTE FUNCTION capture_security_database_change();

DROP TRIGGER IF EXISTS monitor_privacy_admin_permissions
ON privacy_admin_permissions;

CREATE TRIGGER monitor_privacy_admin_permissions
AFTER INSERT OR UPDATE OR DELETE ON privacy_admin_permissions
FOR EACH ROW EXECUTE FUNCTION capture_security_database_change();

DROP TRIGGER IF EXISTS monitor_privacy_security_owners
ON privacy_security_owners;

CREATE TRIGGER monitor_privacy_security_owners
AFTER INSERT OR UPDATE OR DELETE ON privacy_security_owners
FOR EACH ROW EXECUTE FUNCTION capture_security_database_change();

DROP TRIGGER IF EXISTS monitor_security_alerts
ON security_alerts;

CREATE TRIGGER monitor_security_alerts
AFTER INSERT OR UPDATE OR DELETE ON security_alerts
FOR EACH ROW EXECUTE FUNCTION capture_security_database_change();

DROP TRIGGER IF EXISTS monitor_security_events
ON security_events;

CREATE TRIGGER monitor_security_events
AFTER INSERT OR UPDATE OR DELETE ON security_events
FOR EACH ROW EXECUTE FUNCTION capture_security_database_change();
