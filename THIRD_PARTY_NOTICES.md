# Third-Party Notices

No source code has been copied from the GitHub reference repositories listed in `docs/GITHUB_REFERENCE_AUDIT.md`.

Runtime dependencies used by the optional workers are installed from their normal package registries:

- Python: FastAPI, httpx, Uvicorn.
- Rust: reqwest, Tokio, serde_json.
- Frontend: existing project dependencies, including React, TanStack Router, lucide-react, and @supabase/supabase-js.

Review the licenses of installed dependency versions as part of the project's normal dependency and release process. Keep lockfiles and package manifests under the project's existing policy.
