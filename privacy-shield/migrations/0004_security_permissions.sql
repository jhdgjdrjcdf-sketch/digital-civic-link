
-- Trusted owners who can manage security permissions.
-- This table starts empty. Add trusted owner UUIDs manually.
CREATE TABLE IF NOT EXISTS privacy_security_owners (
    user_id UUID PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Fine-grained permissions assigned to existing security admins.
CREATE TABLE IF NOT EXISTS privacy_admin_permissions (
    user_id UUID NOT NULL
        REFERENCES privacy_admins(user_id)
        ON DELETE CASCADE,

    permission_key TEXT NOT NULL CHECK (
        permission_key IN (
            'security.dashboard.view',
            'security.events.view',
            'security.alerts.view',
            'security.alerts.manage',
            'security.audit.view',
            'security.admins.view',
            'security.admins.manage',
            'security.permissions.manage'
        )
    ),

    granted_by UUID NOT NULL,
    granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (user_id, permission_key)
);

CREATE INDEX IF NOT EXISTS idx_privacy_admin_permissions_user
ON privacy_admin_permissions(user_id);

ALTER TABLE privacy_security_owners ENABLE ROW LEVEL SECURITY;
ALTER TABLE privacy_admin_permissions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE privacy_security_owners
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON TABLE privacy_admin_permissions
FROM PUBLIC, anon, authenticated;
