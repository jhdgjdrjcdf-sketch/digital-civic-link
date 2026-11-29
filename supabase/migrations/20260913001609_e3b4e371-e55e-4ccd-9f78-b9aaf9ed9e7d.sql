
async fn academy_rpc(
    State(state): State<AppState>,
    Path(function): Path<String>,
    headers: HeaderMap,
    Json(arguments): Json<Value>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    // الوظائف المسموح باستدعائها من خدمة الأكاديمية
    let allowed = matches!(
        function.as_str(),
        "enroll_course"
            | "course_progress"
            | "complete_lesson"
            | "set_last_lesson"
            | "finalize_course"
            | "verify_certificate"
    );

    if !allowed {
        return Err(error_response(
            StatusCode::NOT_FOUND,
            "Academy function not available",
        ));
    }

    // التحقق من جلسة المستخدم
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
