# DCL Virtual Museum — isolated starter module

Starter scaffold for a virtual museum section. It is deliberately isolated and does not overwrite existing routes or global styles.

## Contents
- `src/VirtualMuseum.tsx`: React Three Fiber visitor experience, walk camera and exhibit report panel.
- `src/exhibits.ts`: data-driven exhibit records (demo placeholders only).
- `src/museum.css`: styles scoped to museum class names.
- `backend-dotnet/`: optional ASP.NET Core 8 content API starter.
- `native/cpp/` and `native/c/`: optional native helper source; not required to run the website.

## Integration
1. Copy the contents of `src/` into `src/features/virtual-museum/` in Digital Civic Link.
2. From the project root run: `bun add three @react-three/fiber @react-three/drei`.
3. Create `src/routes/museum.tsx`:
   ```tsx
   import VirtualMuseum from '@/features/virtual-museum/VirtualMuseum';
   export default function MuseumRoute() { return <VirtualMuseum />; }
   ```
   If your TanStack route tree uses another convention, register `/museum` using the existing pattern; do not replace router configuration.
4. Add a link to `/museum` in the existing navigation.
5. Run `bun run build`; test desktop and mobile before merging.

## Current prototype
- Desktop pointer-lock camera; WASD navigation after clicking Start.
- Click exhibit signs to open a report with description, impact, year and document links.
- Gallery shell is procedural. Three sample records are placeholders, not claims about real achievements.
- Phone touch joystick and real GLB assets are a next implementation stage, not included as finished features.

## Performance plan
- Keep initial scene light; lazy-load GLB models only when entering a hall.
- Compress meshes and textures; use GLB and KTX2 where appropriate.
- Cap pixel ratio (set to 1.5), reduce shadows on mobile, and avoid React state updates every frame.
- Use instancing for repeated props; dispose geometries/textures when unloading halls.
- Provide a low-quality mode and a 2D/list fallback for weak devices.

## Language responsibilities
C# is an optional separate content API. C++ and C are optional native utilities and are not linked into the web runtime. Do not add native complexity without a measured need. Browser execution would require a separately tested WebAssembly build. Vercel does not automatically host the .NET API; host it separately or keep content in the existing Supabase database.
