# Architecture

```text
React / TanStack route / Three.js
          |
          | GET /api/museum/exhibits
          v
ASP.NET Core 8 (C#) ---- memory cache / JSON repository
          |
          +---- static media URLs (CDN/object storage)

Content preparation pipeline (outside the request path):
  C++ OpenCV -> WebP thumbnails
  Rust       -> asset manifest/path validation
  Kotlin     -> bounded-concurrency archive hashing/manifest
```

Native tools are intentionally kept out of the browser request path. This prevents the website from depending on a native runtime being installed on a visitor's device. The Kotlin worker is an offline archive utility, not a second web server.

The Museum API exposes `GET /api/museum/exhibits` and
`GET /api/museum/exhibits/{id}` from `backend-dotnet/data/exhibits.json`.
Configure the comma-separated `FRONTEND_ORIGINS` setting for deployed frontend
origins; localhost ports 3000 and 5173 are used only when it is unset.
