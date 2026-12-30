# Asset sources

## Look and rendering code

[Woolgathering](https://github.com/charlsyang/woolgathering) by Charlsy Yang, [MIT](src/meadow/LICENSE). Used for the light, sky, clouds, hill shading, grass, daisies, lens effects, and the fleece shading and body shape. Files taken from it say so at the top. Its music, sound effects and reference photos are not MIT and are not used here.

## Scanned art


The scanned art is from [Poly Haven](https://polyhaven.com) under [CC0](https://polyhaven.com/license): any use, no credit required.
Files were downloaded from the [zuujis-cc0](https://github.com/zuujis-cc0) GitHub mirror and checked against its published SHA-256 values. `tools/assets.lock.json` lists every file with its original Poly Haven address.

| Used for | Asset | Change made |
| --- | --- | --- |
| Trees | [tree_small_02](https://polyhaven.com/a/tree_small_02) | About 2M triangles reduced to about 3,500 |
| Bare earth | [brown_mud](https://polyhaven.com/a/brown_mud) | Resized |
| Barn walls, doors, trim | [weathered_planks](https://polyhaven.com/a/weathered_planks) | Resized, tinted |
| Barn roof | [corrugated_iron_02](https://polyhaven.com/a/corrugated_iron_02) | Resized, tinted |
| Barn plinth | [stacked_stone_wall](https://polyhaven.com/a/stacked_stone_wall) | Resized, tinted |
| Fence, gate, barn frame | [rough_wood](https://polyhaven.com/a/rough_wood) | Resized, tinted |
| Straw | [withered_grass](https://polyhaven.com/a/withered_grass) | Resized, tinted |

## Made for this project

The sheep model, skeleton and animations (`tools/build-sheep.py`), the curly wool texture (`tools/build-curls.py`), the clipper and its motor sound (`src/sheep/clipper.ts`), wind, birds and bleats (`src/core/sound.ts`), and the terrain, barn, fence, gate, trough, bales and water.

Library: [three.js](https://github.com/mrdoob/three.js) (MIT).
