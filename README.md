# Pocket Paddock

Golden-hour sheep farm in Three.js and Vite, in the style of [Woolgathering](https://github.com/charlsyang/woolgathering). A farm, a flock and an electric clipper: tap a sheep and shear it.

    pnpm install
    pnpm dev        # serves on your network, so a phone can open it
    pnpm build      # type-check and build to dist/

On touch screens the only button is Regrow wool, shown once wool is off. Tap a sheep and sweep to shear it; tap beside it or pinch out to go back. A shorn sheep is let go by itself after a few seconds. On an iPhone, Share > Add to Home Screen opens it without the browser bars.

Rebuilding the art is optional, since the results are in `public/assets`.

- Scanned textures and tree: `python3 tools/fetch-assets.py && node tools/build-tree.mjs && node tools/bake.mjs && python3 tools/build-textures.py` (Pillow, numpy, Playwright)
- Sheep: `python3 tools/build-sheep.py` (numpy, scikit-image, fast-simplification)
- Curly wool texture: `python3 tools/build-curls.py` (numpy, scipy, Pillow)
- Clouds and wool noise: `pnpm dev --port 5180`, then `node tools/sky/bake.mjs && python3 tools/sky/pack.py`

Sources and licences: [ASSETS.md](ASSETS.md).
