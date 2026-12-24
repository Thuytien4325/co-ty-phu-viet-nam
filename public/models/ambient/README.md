# Ambient 3D Models

## Space Whale

- File: `public/models/ambient/space_whale.glb`
- Author: **Pieter Pauwels** (https://sketchfab.com/Pieter_Pauwels)
- Title: **Space Whale**
- Source: https://sketchfab.com/3d-models/space-whale-219761b911ec48248ae5ffea8056c6bb
- License: **CC-BY-4.0** (http://creativecommons.org/licenses/by/4.0/)

### Optimization Notes

- Removed the background sky spheres (`Sphere`, `Sphere.001`) and floating planet/star props (`Cube.003`-`Cube.027`), keeping only the whale mesh (`Cube_Material Colour_0`).
- Baked a `-90 deg` X rotation and centered bounds at the origin so the whale faces `+Z` (nose), tail `-Z`, dorsal `+Y`.
- Simplified the whale body with `glTF-Transform` + `meshoptimizer` (`ratio: 0.35`, `error: 0.005`) from 18,368 to 6,428 triangles.
- Rebuilt the inverted-hull white toon outline (`WhaleOutline`, 6,428 triangles) from area-weighted smooth normals of the simplified body (`+0.105` offset, flipped winding) to eliminate z-fighting on simplified fins.
- Converted the `16x8` palette texture to lossless WebP (`EXT_texture_webp`, 98 bytes; body pixel `#aae0e7` preserved exactly).
- Compressed geometry with `EXT_meshopt_compression` (high) and `KHR_mesh_quantization`; validated with 0 errors and 0 warnings.
- Final asset size: 54,388 bytes (down from 11,817,832 bytes, -99.54%), 12,856 total triangles, 7,426 vertices, 2 draw calls.
