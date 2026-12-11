# DCL Exam Engine (C++)

Private grading service for Digital Civic Link. It accepts grading payloads only from the Supabase Edge Function, protected by `X-Engine-Secret`.

Set `DCL_EXAM_ENGINE_SECRET` to the same random value in the engine runtime and
the Supabase Edge Function secret store. The value must be at least 32
characters; never expose it through a `VITE_` variable. Set
`DCL_EXAM_ENGINE_URL` only in the Edge Function environment.

## Local build and tests

```bash
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --parallel
ctest --test-dir build --output-on-failure
```

## Container image

Run this from the `services` directory:

```bash
docker build -f Dockerfile -t dcl-exam-engine .
```