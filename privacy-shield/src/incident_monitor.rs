
use tracing::{error, warn};

pub fn report_security_event(event: &str) {
    match event {
        "authentication_failure" =>
            warn!("Security event: authentication failure"),

        "unauthorized_access" =>
            warn!("Security event: unauthorized access"),

        "database_failure" =>
            error!("Security event: database failure"),

        _ =>
            warn!("Security event: general security event"),
    }
}
