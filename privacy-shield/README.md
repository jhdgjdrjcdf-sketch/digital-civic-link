
# DCL Privacy Shield

Independent Rust service for privacy-conscious
membership data handling.

## Architecture

- Rust and Axum API
- Private PostgreSQL database
- AWS KMS data-key encryption
- Supabase Auth token verification
- Random QR verification tokens
- Minimal audit events

## Environment

Configure the following server-side variables:

- HOST
- PORT
- DATABASE_URL
- SUPABASE_URL
- SUPABASE_ANON_KEY
- AWS_REGION
- AWS_KMS_KEY_ID
- IDENTITY_RETENTION_DAYS

Never commit real credentials.

## Database

Apply the migration:

migrations/0001_privacy_shield.sql

Use a dedicated PostgreSQL database.
Do not expose it through a public Data API.

## Build

cargo check
cargo test
cargo build --release

## Run

cargo run

## Health check

GET /health

## QR verification

GET /api/v1/verify?token=...

The verification endpoint returns only a boolean.

## Important

This is a starter implementation, not a
production-certified security system.

Before production:

- Complete security review.
- Add rate limiting at the ingress.
- Add request-size limits.
- Configure secure TLS.
- Test backup restoration.
- Review database access policies.
- Add integration tests.
- Connect the React membership interface.
- Review retention and legal requirements.
