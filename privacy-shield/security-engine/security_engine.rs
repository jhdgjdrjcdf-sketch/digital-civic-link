
use tokio::process::Command;

const ALLOWED_EVENTS: &[&str] = &[
    "honeypot_probe",
    "auth_failure",
    "admin_access_denied",
    "rate_limit_triggered",
];

const VALID_LEVELS: &[&str] = &[
    "low",
    "medium",
    "high",
    "critical",
];

pub async fn evaluate_risk(
    event_type: &str,
    recent_count: i64,
) -> &'static str {

    if !ALLOWED_EVENTS.contains(&event_type) {
        return "medium";
    }

    if recent_count < 0 {
        return "medium";
    }

    let output = Command::new("dcl-security-analyzer")
        .arg(event_type)
        .arg(recent_count.to_string())
        .output()
        .await;

    let Ok(output) = output else {
        tracing::warn!(
            "Security analyzer unavailable; using review level"
        );

        return "medium";
    };

    if !output.status.success() {
        return "medium";
    }

    let level = String::from_utf8_lossy(&output.stdout);
    let level = level.trim();

    if VALID_LEVELS.contains(&level) {
        match level {
            "low" => "low",
            "medium" => "medium",
            "high" => "high",
            "critical" => "critical",
            _ => "medium",
        }
    } else {
        "medium"
    }
}
