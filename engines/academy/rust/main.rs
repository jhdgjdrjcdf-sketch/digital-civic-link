
use axum::{
    extract::{Path, State},
    http::{header, HeaderMap, HeaderValue, Method, StatusCode},
    routing::{get, post},
    Json, Router,
};
use academy_rust::calculate_mastery;
use reqwest::Client;
use serde_json::{json, Value};
use std::{env, net::SocketAddr};
use tower_http::{
    cors::CorsLayer,
    trace::TraceLayer,
};

#[derive(Clone)]
struct AppState {
    client: Client,
    supabase_url: String,
    anon_key: String,
}

fn error_response(
    status: StatusCode,
    message: &str,
) -> (StatusCode, Json<Value>) {
    (status, Json(json!({ "error": message })))
}

async fn health() -> Json<Value> {
    Json(json!({
        "service": "DCL Academy Engine",
        "status": "running",
        "engine": "Rust"
    }))
}


.route(
    "/v1/academy/mastery",
    post(calculate_student_mastery),
)

async fn calculate_student_mastery(
    headers: HeaderMap,
    Json(payload): Json<Value>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let scores = payload
        .get("scores")
        .and_then(Value::as_array)
        .ok_or_else(|| {
            error_response(
                StatusCode::BAD_REQUEST,
                "Scores array is required",
            )
        })?;

    let mut valid_scores = Vec::new();

    for score in scores {
        let value = score.as_f64().ok_or_else(|| {
            error_response(
                StatusCode::BAD_REQUEST,
                "Invalid score value",
            )
        })?;

        if !(0.0..=100.0).contains(&value) {
            return Err(error_response(
                StatusCode::BAD_REQUEST,
                "Scores must be between 0 and 100",
            ));
        }

        valid_scores.push(value);
    }

    if valid_scores.is_empty() {
        return Err(error_response(
            StatusCode::BAD_REQUEST,
            "At least one score is required",
        ));
    }

    let (average, level) = calculate_mastery(&valid_scores);

    let label = match level {
        0 => "Needs improvement",
        1 => "Beginner",
        2 => "Intermediate",
        3 => "Advanced",
        _ => "Unknown",
    };

    Ok(Json(json!({
        "average_score": average,
        "mastery_level": level,
        "mastery_label": label,
        "total_scores": valid_scores.len()
    })))
}


async fn authenticate(
    state: &AppState,
    headers: &HeaderMap,
) -> Result<String, StatusCode> {
    let authorization = headers
        .get(header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .ok_or(StatusCode::UNAUTHORIZED)?;

    let token = authorization
        .strip_prefix("Bearer ")
        .filter(|value| !value.is_empty())
        .ok_or(StatusCode::UNAUTHORIZED)?;

    let response = state.client
        .get(format!("{}/auth/v1/user", state.supabase_url))
        .header("apikey", &state.anon_key)
        .bearer_auth(token)
        .send()
        .await
        .map_err(|_| StatusCode::BAD_GATEWAY)?;

    if !response.status().is_success() {
        return Err(StatusCode::UNAUTHORIZED);
    }

    Ok(token.to_owned())
}

async fn academy_rpc(
    State(state): State<AppState>,
    Path(function): Path<String>,
    headers: HeaderMap,
    Json(arguments): Json<Value>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    // لا تسمح باستدعاء أي RPC عشوائي.
    let allowed = matches!(
    function.as_str(),
    "enroll_course"
        | "complete_lesson"
        | "course_progress"
        | "finalize_course"
        | "verify_certificate"
);

    if !allowed {
        return Err(error_response(
            StatusCode::NOT_FOUND,
            "Academy function not available",
        ));
    }

    let token = authenticate(&state, &headers)
        .await
        .map_err(|status| {
            error_response(status, "Authentication failed")
        })?;

    let url = format!(
        "{}/rest/v1/rpc/{}",
        state.supabase_url,
        function
    );

    let response = state.client
        .post(url)
        .header("apikey", &state.anon_key)
        .bearer_auth(token)
        .json(&arguments)
        .send()
        .await
        .map_err(|_| {
            error_response(
                StatusCode::BAD_GATEWAY,
                "Supabase connection failed",
            )
        })?;

    let status = StatusCode::from_u16(
        response.status().as_u16()
    ).unwrap_or(StatusCode::BAD_GATEWAY);

    let body = response.text().await.unwrap_or_default();

    if !status.is_success() {
        tracing::error!(
            "Academy RPC failed: {} returned {}",
            function,
            status
        );

        return Err(error_response(
            status,
            "Academy operation failed",
        ));
    }

    let data: Value = serde_json::from_str(&body)
        .unwrap_or_else(|_| json!({ "result": body }));

    Ok(Json(data))
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            env::var("RUST_LOG")
                .unwrap_or_else(|_| "info".to_string())
        )
        .init();

    let supabase_url = env::var("SUPABASE_URL")
        .expect("SUPABASE_URL is required")
        .trim_end_matches('/')
        .to_string();

    let anon_key = env::var("SUPABASE_ANON_KEY")
        .expect("SUPABASE_ANON_KEY is required");

    let allowed_origin = env::var("ACADEMY_ALLOWED_ORIGIN")
        .expect("ACADEMY_ALLOWED_ORIGIN is required");

    let origin = HeaderValue::from_str(&allowed_origin)
        .expect("Invalid ACADEMY_ALLOWED_ORIGIN");

    let state = AppState {
        client: Client::new(),
        supabase_url,
        anon_key,
    };

    let cors = CorsLayer::new()
        .allow_origin(origin)
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::OPTIONS,
        ])
        .allow_headers([
            header::AUTHORIZATION,
            header::CONTENT_TYPE,
            header::HeaderName::from_static("apikey"),
        ]);

    let app = Router::new()
        .route("/health", get(health))
        .route(
            "/v1/academy/rpc/{function}",
            post(academy_rpc),
        )
        .with_state(state)
        .layer(cors)
        .layer(TraceLayer::new_for_http());

    let address = SocketAddr::from(([0, 0, 0, 0], 8080));

    tracing::info!(
        "DCL Academy Engine listening on {}",
        address
    );

    let listener = tokio::net::TcpListener::bind(address)
        .await
        .expect("Failed to bind server");

    axum::serve(listener, app)
        .await
        .expect("Academy server failed");
}
