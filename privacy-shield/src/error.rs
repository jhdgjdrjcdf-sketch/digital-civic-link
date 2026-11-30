
use axum::{
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};

use serde_json::json;

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("Unauthorized")]
    Unauthorized,

    #[error("Forbidden")]
    Forbidden,

    #[error("Not found")]
    NotFound,

    #[error("Invalid request")]
    InvalidRequest,


    #[error("Too many requests")]
    RateLimited,


    #[error("Service unavailable")]
    Unavailable,

    #[error("Internal server error")]
    Internal,
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {

        let (status, message) = match self {

            Self::Unauthorized => (
                StatusCode::UNAUTHORIZED,
                "Unauthorized"
            ),

            Self::Forbidden => (
                StatusCode::FORBIDDEN,
                "Forbidden"
            ),

            Self::NotFound => (
                StatusCode::NOT_FOUND,
                "Not found"
            ),

            Self::InvalidRequest => (
                StatusCode::BAD_REQUEST,
                "Invalid request"
            ),
          
                Self::RateLimited => (
            StatusCode::TOO_MANY_REQUESTS,
                "Too many requests"
            ),

            Self::Unavailable => (
                StatusCode::SERVICE_UNAVAILABLE,
                "Service unavailable"
            ),

            Self::Internal => (
                StatusCode::INTERNAL_SERVER_ERROR,
                "Internal error"
            ),
        };

        (
            status,
            Json(json!({
                "error": message
            }))
        ).into_response()
    }
}
