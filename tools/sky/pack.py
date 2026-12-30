"""Packs the baked clouds and wool noise from raw/sky into public/assets/textures."""
from pathlib import Path
import numpy as np
from PIL import Image
R = Path(__file__).resolve().parents[2]; O = R / 'public/assets/textures'
Image.fromarray(np.frombuffer((R / 'raw/sky/clouds.rgba').read_bytes(), np.uint8).reshape(-1, 4096, 4)).save(O / 'clouds.webp', quality=88, alpha_quality=92, method=5, exact=True)
Image.open(R / 'raw/sky/noise.png').convert('RGB').save(O / 'wool.webp', quality=95, method=6)
