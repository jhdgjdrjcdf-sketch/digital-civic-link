//! Centralized authentication and authorization boundary for protected handlers.
//! Admin operations require both an active privacy_admins row and Supabase aal2 MFA.
pub use crate::auth::{require_admin, require_user, AuthUser};
