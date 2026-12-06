# Integration guide

1. Back up the current museum component before editing.
2. Copy `MuseumEnvironment.tsx` into the museum feature folder, for example:
   `src/components/museum/MuseumEnvironment.tsx`
3. In the file that already creates the existing `THREE.Scene`, import:

```tsx
import {
  buildIraqiMuseumEnvironment,
  disposeMuseumEnvironment,
} from "@/components/museum/MuseumEnvironment";
```

4. After the existing scene is created, add the new environment:

```tsx
const museumEnvironment = buildIraqiMuseumEnvironment();
scene.add(museumEnvironment);
```

5. Keep your current camera, renderer, animation loop, keyboard/touch movement,
   pointer-lock/orbit controls, tour state, and exhibition click handlers unchanged.

6. When the museum scene is disposed or rebuilt, release the environment:

```tsx
disposeMuseumEnvironment(museumEnvironment);
```

## Placement / camera
The hall is centered at `(0, 0, 0)`, spans about 24 units wide and 32 units deep,
and its entrance is at positive Z. For a first visual check, aim the camera toward
`(0, 4, -10)` from approximately `(0, 2.2, 12)`.

## Notes
- The Iraq floor silhouette is a stylized decorative inlay, not a cartographic boundary.
- The scene uses procedural geometry and materials; it does not depend on external 3D models.
- To achieve a truly photorealistic match to the reference, add licensed high-resolution
  stone/relief textures and optimized 3D artifact models later.
- This environment is a visual foundation. It does not automatically connect exhibit
  objects to your existing museum interaction system. Keep or reattach your existing
  interaction targets as needed.
