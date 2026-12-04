
use axum::{
    extract::{DefaultBodyLimit, Multipart, Path, State},
    http::{header, HeaderMap, HeaderValue, Method, StatusCode},
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, Row};
use std::collections::HashMap;
use tower_http::{cors::CorsLayer, limit::RequestBodyLimitLayer};
use uuid::Uuid;

use crate::{
    access_gateway,
    audit_engine,
    encryption_core,
    identity_vault,
    error::{ApiResult, AppError},
    incident_monitor,
    privacy_engine,
    state::AppState,
    verification_service,
};

const MAX_REQUEST_BYTES: usize = 5 * 1024 * 1024;

pub fn router(state: AppState, frontend_origin: String) -> Router {
    let origin = frontend_origin
        .parse::<HeaderValue>()
        .expect("FRONTEND_ORIGIN must be a valid origin");

    let cors = CorsLayer::new()
        .allow_origin(origin)
        .allow_methods([Method::GET, Method::POST, Method::OPTIONS])
        .allow_headers([header::AUTHORIZATION, header::CONTENT_TYPE]);

    Router::new()
        .route("/health", get(health))
        .route("/v1/memberships", post(create_membership))
        .route("/v1/memberships/me", get(my_memberships))
        .route(
            "/v1/memberships/me/verification-token",
            post(create_verification_token),
        )
        .route("/v1/verify/{token}", get(verify_membership))
        .route("/v1/admin/memberships", get(admin_list_memberships))
        .route(
            "/v1/admin/memberships/{id}/review",
            post(review_membership),
        )
        .route(
            "/v1/admin/memberships/{id}/identity",
            get(admin_read_identity),
        )
        .layer(DefaultBodyLimit::max(MAX_REQUEST_BYTES))
        .layer(RequestBodyLimitLayer::new(MAX_REQUEST_BYTES))
        .layer(cors)
        // Avoid generic HTTP tracing here: QR tokens are path credentials
        // and must not be copied into request logs by a default URI logger.
        .with_state(state)
}

async fn health() -> impl IntoResponse {
    Json(serde_json::json!({
        "status": "ok",
        "service": "dcl-privacy-shield"
    }))
}

async fn create_membership(
    State(state): State<AppState>,
    headers: HeaderMap,
    mut multipart: Multipart,
) -> ApiResult<impl IntoResponse> {
    let user = access_gateway::require_user(&state, &headers).await?;

    let mut fields: HashMap<String, String> = HashMap::new();
    let mut document: Option<(String, Vec<u8>)> = None;

    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|_| AppError::bad_request())?
    {
        let name = field.name().unwrap_or_default().to_string();

        if name == "id_document" {
            let mime = field.content_type().unwrap_or_default().to_string();

            if mime != "image/jpeg" && mime != "image/png" {
                return Err(AppError::bad_request());
            }

            let bytes = field
                .bytes()
                .await
                .map_err(|_| AppError::bad_request())?;

            if bytes.len() > privacy_engine::MAX_DOCUMENT_BYTES {
                return Err(AppError::bad_request());
            }

            document = Some((mime, bytes.to_vec()));
        } else {
            if ![
                "full_name",
                "phone",
                "governorate",
                "district",
                "education_level",
                "reason",
            ]
            .contains(&name.as_str())
            {
                return Err(AppError::bad_request());
            }

            let value = field
                .text()
                .await
                .map_err(|_| AppError::bad_request())?;

            if value.len() > 2_500 {
                return Err(AppError::bad_request());
            }

            fields.insert(name, value);
        }
    }

    let get = |key: &str| fields.get(key).cloned().unwrap_or_default();

    let (mime, bytes) = document.ok_or_else(AppError::bad_request)?;

    let identity = privacy_engine::build_identity(
        get("full_name"),
        get("phone"),
        get("governorate"),
        get("district"),
        get("education_level"),
        get("reason"),
        mime,
        &bytes,
    )?;

    let open_request: bool = sqlx::query_scalar(
        "SELECT EXISTS(
            SELECT 1 FROM membership_records
            WHERE owner_id = $1
            AND status IN ('pending','active')
        )",
    )
    .bind(user.id)
    .fetch_one(&state.db)
    .await
    .map_err(|_| AppError::internal())?;

    if open_request {
        return Err(AppError::conflict());
    }

    let membership_id = Uuid::new_v4();

    let serialized =
        serde_json::to_vec(&identity).map_err(|_| AppError::internal())?;

    let encrypted = encryption_core::encrypt(
        &state.kms,
        &state.kms_key_id,
        membership_id.as_bytes(),
        &serialized,
    )
    .await?;

    let mut tx = state
        .db
        .begin()
        .await
        .map_err(|_| AppError::internal())?;

    let insert_result = sqlx::query(
        "INSERT INTO membership_records(id, owner_id, status)
         VALUES($1, $2, 'pending')",
    )
    .bind(membership_id)
    .bind(user.id)
    .execute(&mut *tx)
    .await;

    if let Err(error) = insert_result {
        if error
            .as_database_error()
            .and_then(|e| e.code())
            .as_deref()
            == Some("23505")
        {
            return Err(AppError::conflict());
        }

        return Err(AppError::internal());
    }

    identity_vault::store(
        &mut tx,
        membership_id,
        encrypted,
        &identity.document_mime_type,
    )
    .await
    .map_err(|_| AppError::internal())?;

    audit_engine::write_event(
        &mut tx,
        Some(user.id),
        Some(membership_id),
        "MEMBERSHIP_SUBMITTED",
    )
    .await
    .map_err(|_| AppError::internal())?;

    tx.commit()
        .await
        .map_err(|_| AppError::internal())?;

    Ok((
        StatusCode::CREATED,
        Json(serde_json::json!({
            "membership_id": membership_id,
            "status": "pending"
        })),
    ))
}

#[derive(Serialize, FromRow)]
struct MembershipSummary {
    id: Uuid,
    status: String,
    created_at: DateTime<Utc>,
    reviewed_at: Option<DateTime<Utc>>,
}

async fn my_memberships(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> ApiResult<Json<Vec<MembershipSummary>>> {
    let user = access_gateway::require_user(&state, &headers).await?;

    let rows = sqlx::query_as::<_, MembershipSummary>(
        "SELECT id, status, created_at, reviewed_at
         FROM membership_records
         WHERE owner_id = $1
         ORDER BY created_at DESC
         LIMIT 20",
    )
    .bind(user.id)
    .fetch_all(&state.db)
    .await
    .map_err(|_| AppError::internal())?;

    Ok(Json(rows))
}

async fn create_verification_token(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> ApiResult<Json<serde_json::Value>> {
    let user = access_gateway::require_user(&state, &headers).await?;

    let membership_id: Option<Uuid> = sqlx::query_scalar(
        "SELECT id FROM membership_records
         WHERE owner_id = $1 AND status = 'active'
         ORDER BY created_at DESC
         LIMIT 1",
    )
    .bind(user.id)
    .fetch_optional(&state.db)
    .await
    .map_err(|_| AppError::internal())?;

    let membership_id = membership_id.ok_or_else(AppError::forbidden)?;

    let (token, hash) = verification_service::issue_token();

    let mut tx = state
        .db
        .begin()
        .await
        .map_err(|_| AppError::internal())?;

    sqlx::query(
        "UPDATE verification_tokens
         SET revoked_at = NOW()
         WHERE membership_id = $1 AND revoked_at IS NULL",
    )
    .bind(membership_id)
    .execute(&mut *tx)
    .await
    .map_err(|_| AppError::internal())?;

    sqlx::query(
        "INSERT INTO verification_tokens(membership_id, token_hash)
         VALUES($1, $2)",
    )
    .bind(membership_id)
    .bind(hash)
    .execute(&mut *tx)
    .await
    .map_err(|_| AppError::internal())?;

    audit_engine::write_event(
        &mut tx,
        Some(user.id),
        Some(membership_id),
        "VERIFICATION_TOKEN_ISSUED",
    )
    .await
    .map_err(|_| AppError::internal())?;

    tx.commit()
        .await
        .map_err(|_| AppError::internal())?;

    Ok(Json(serde_json::json!({
        "token": token,
        "verification_path": format!("/v1/verify/{token}")
    })))
}

async fn verify_membership(
    State(state): State<AppState>,
    Path(token): Path<String>,
) -> ApiResult<Json<serde_json::Value>> {
    let Some(hash) = verification_service::token_hash(&token) else {
        return Ok(Json(serde_json::json!({
            "valid": false,
            "status": "unknown"
        })));
    };

    let row = sqlx::query(
        "SELECT m.status
         FROM verification_tokens t
         JOIN membership_records m ON m.id = t.membership_id
         WHERE t.token_hash = $1
         AND t.revoked_at IS NULL
         LIMIT 1",
    )
    .bind(hash)
    .fetch_optional(&state.db)
    .await
    .map_err(|_| AppError::internal())?;

    let Some(row) = row else {
        return Ok(Json(serde_json::json!({
            "valid": false,
            "status": "unknown"
        })));
    };

    let status: String = row
        .try_get("status")
        .map_err(|_| AppError::internal())?;

    Ok(Json(serde_json::json!({
        "valid": status == "active",
        "status": status,
        "issuer": "تجمع الفاو زاخو"
    })))
}

#[derive(Serialize, FromRow)]
struct AdminMembershipSummary {
    id: Uuid,
    status: String,
    created_at: DateTime<Utc>,
    reviewed_at: Option<DateTime<Utc>>,
}

async fn admin_list_memberships(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> ApiResult<Json<Vec<AdminMembershipSummary>>> {
    let _admin = access_gateway::require_admin(&state, &headers).await?;

    let rows = sqlx::query_as::<_, AdminMembershipSummary>(
        "SELECT id, status, created_at, reviewed_at
         FROM membership_records
         ORDER BY created_at DESC
         LIMIT 100",
    )
    .fetch_all(&state.db)
    .await
    .map_err(|_| AppError::internal())?;

    Ok(Json(rows))
}

#[derive(Deserialize)]
struct ReviewBody {
    status: String,
}

async fn review_membership(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    Json(body): Json<ReviewBody>,
) -> ApiResult<Json<serde_json::Value>> {
    let admin = access_gateway::require_admin(&state, &headers).await?;

    if !["active", "rejected", "suspended", "revoked"]
        .contains(&body.status.as_str())
    {
        return Err(AppError::bad_request());
    }

    let mut tx = state
        .db
        .begin()
        .await
        .map_err(|_| AppError::internal())?;

    let updated = sqlx::query(
        "UPDATE membership_records
         SET status = $1, reviewed_at = NOW(), reviewed_by = $2
         WHERE id = $3
         AND status IN ('pending','active','suspended')
         RETURNING id",
    )
    .bind(&body.status)
    .bind(admin.id)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|_| AppError::internal())?;

    if updated.is_none() {
        return Err(AppError::not_found());
    }

    if state.retention_days > 0 {
        sqlx::query(
            "UPDATE identity_vault
             SET expires_at = NOW() + ($1 * INTERVAL '1 day')
             WHERE membership_id = $2",
        )
        .bind(state.retention_days as f64)
        .bind(id)
        .execute(&mut *tx)
        .await
        .map_err(|_| AppError::internal())?;
    }

    if body.status != "active" {
        sqlx::query(
            "UPDATE verification_tokens
             SET revoked_at = NOW()
             WHERE membership_id = $1
             AND revoked_at IS NULL",
        )
        .bind(id)
        .execute(&mut *tx)
        .await
        .map_err(|_| AppError::internal())?;
    }

    audit_engine::write_event(
        &mut tx,
        Some(admin.id),
        Some(id),
        "MEMBERSHIP_STATUS_CHANGED",
    )
    .await
    .map_err(|_| AppError::internal())?;

    tx.commit()
        .await
        .map_err(|_| AppError::internal())?;

    Ok(Json(serde_json::json!({
        "membership_id": id,
        "status": body.status
    })))
}

async fn admin_read_identity(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<privacy_engine::IdentityPayload>> {
    let admin = access_gateway::require_admin(&state, &headers).await?;

    let row = identity_vault::fetch(&state.db, id)
        .await
        .map_err(|_| AppError::internal())?
        .ok_or_else(AppError::not_found)?;

    let plaintext = encryption_core::decrypt(
        &state.kms,
        &state.kms_key_id,
        id.as_bytes(),
        &row.encrypted_payload,
        &row.nonce,
        &row.encrypted_data_key,
    )
    .await?;

    let identity =
        serde_json::from_slice::<privacy_engine::IdentityPayload>(&plaintext)
            .map_err(|_| AppError::internal())?;

    audit_engine::write_event_pool(
        &state.db,
        Some(admin.id),
        Some(id),
        "IDENTITY_VIEWED_BY_ADMIN",
    )
    .await;

    incident_monitor::record(
        &state.db,
        Some(admin.id),
        "SENSITIVE_IDENTITY_ACCESS",
    )
    .await;

    Ok(Json(identity))
}
