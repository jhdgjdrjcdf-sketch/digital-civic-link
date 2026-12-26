# GitHub Reference Audit

These repositories were inspected as architectural references. No third-party source files have been copied into the CNC package.

| Repository | Useful concepts | License checked / handling |
|---|---|---|
| https://github.com/novuhq/novu | Workflows, inbox, preferences, channels, templates | Root LICENSE was not confirmed in this review; architecture reference only until license is verified |
| https://github.com/gotify/server | REST messages, WebSocket delivery, admin UI, users | MIT; reference only |
| https://github.com/binwiederhier/ntfy | HTTP publish/subscribe, topic model, self-hosting | Apache-2.0; reference only |
| https://github.com/fastapi/fastapi | API patterns and dependency injection | MIT |
| https://github.com/taskiq-python/taskiq | Async distributed task queue concepts | MIT; maintenance and broker compatibility should be checked before adoption |
| https://github.com/apalis-dev/apalis | Rust workers, retries, scheduling, storage backends | MIT |
| https://github.com/tokio-rs/axum | Async Rust API and middleware architecture | MIT |
| https://github.com/web-push-libs/web-push | Web Push protocol and VAPID sending | MPL-2.0 |
| https://github.com/firebase/firebase-admin-node | Server-side Firebase messaging integration | Apache-2.0 |
| https://github.com/firebase/firebase-admin-python | Server-side Firebase SDK patterns | Apache-2.0 |

This implementation uses the project's existing Supabase and TypeScript stack for the active in-app feature. The Python and Rust packages are small optional scheduler clients; they do not vendor code from the listed projects.
