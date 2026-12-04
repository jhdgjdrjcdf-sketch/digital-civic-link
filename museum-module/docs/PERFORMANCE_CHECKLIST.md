# Performance and release checklist

## Browser / 3D
- [ ] Check desktop integrated graphics and a mid-range Android phone.
- [ ] Keep DPR at 1–1.5; test 1.0 low mode.
- [ ] Avoid expensive real-time shadows on mobile.
- [ ] Use compressed WebP/KTX2 textures and GLB models.
- [ ] Instance repeated geometry and keep draw calls low.
- [ ] Dispose geometries, materials and textures when unloading a scene.
- [ ] Do not call React state setters from `useFrame`.
- [ ] Lazy-load optional galleries and media.
- [ ] Verify keyboard, touch, reduced-motion and 2D fallback.
- [ ] Measure with browser Performance and WebGL frame diagnostics.

## API
- [ ] Configure production CORS origins explicitly.
- [ ] Put API behind HTTPS.
- [ ] Add rate limiting before public write endpoints are introduced.
- [ ] Keep admin operations authenticated and authorized server-side.
- [ ] Monitor `/health` and API latency.
- [ ] Use a CDN for static images rather than proxying large files through JSON API.

## Images
- [ ] Generate thumbnails before deployment.
- [ ] Reject huge source images and unsupported formats.
- [ ] Keep originals in object storage; serve derivatives via CDN.
- [ ] Never trust file extension as proof of actual content type.

## Release gate
- [ ] `bun run build`
- [ ] `dotnet build`
- [ ] `cargo check`
- [ ] `cmake -S native/cpp -B build && cmake --build build` (with OpenCV installed)
- [ ] `gradle run` in Kotlin worker
- [ ] Confirm museum route works after route-tree generation.
