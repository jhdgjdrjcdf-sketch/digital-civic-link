use axum::{http::StatusCode, response::{IntoResponse, Response}, Json};
use serde::Serialize;

#[derive(Debug)]
pub struct AppError {
    pub status: StatusCode,
    pub code: &'static str,
    pub message: &'static str,
}

#[derive(Serialize)]
struct ErrorBody {
    error: ErrorDetail,
}
#[derive(Serialize)]
struct ErrorDetail {
    code: &'static str,
    message: &'static str,
}

impl AppError {
    pub fn bad_request() -> Self { Self { status: StatusCode::BAD_REQUEST, code: "INVALID_REQUEST", message: "The request is invalid." } }
    pub fn unauthorized() -> Self { Self { status: StatusCode::UNAUTHORIZED, code: "UNAUTHORIZED", message: "Authentication is required." } }
    pub fn forbidden() -> Self { Self { status: StatusCode::FORBIDDEN, code: "FORBIDDEN", message: "You are not permitted to perform this action." } }
    pub fn not_found() -> Self { Self { status: StatusCode::NOT_FOUND, code: "NOT_FOUND", message: "The requested record was not found." } }
    pub fn conflict() -> Self { Self { status: StatusCode::CONFLICT, code: "CONFLICT", message: "An open membership request already exists or the record cannot be changed." } }
    pub fn unavailable() -> Self { Self { status: StatusCode::SERVICE_UNAVAILABLE, code: "SERVICE_UNAVAILABLE", message: "The privacy service is temporarily unavailable." } }
    pub fn internal() -> Self { Self { status: StatusCode::INTERNAL_SERVER_ERROR, code: "INTERNAL_ERROR", message: "An internal error occurred." } }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let body = ErrorBody { error: ErrorDetail { code: self.code, message: self.message } };
        (self.status, Json(body)).into_response()
    }
}

pub type ApiResult<T> = Result<T, AppError>;
