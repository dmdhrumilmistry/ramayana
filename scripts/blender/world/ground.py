"""The surfaces of the ground: rock, grass, scree and sand.

Packs four photographed, tiling surfaces (Poly Haven, CC0) one above another:
ground_color.png (colour) and ground_normal.png (red and green the slope, blue
the height, which decides where one surface shows through another).
"""
import os
import sys

import numpy as np
from PIL import Image

N = 1024
# photograph, colour balance, contrast, and how much of its colour it keeps
LAYERS = [
    ('rock_face_03', (1.12, 1.18, 1.26), 1.0, 0.55),
    ('leafy_grass', (0.80, 1.08, 0.66), 1.0, 0.8),
    ('rocky_trail', (1.02, 1.02, 1.04), 1.0, 0.75),
    ('coast_sand_01', (1.22, 1.16, 1.12), 0.9, 0.8),
]


def load(src, name, kind):
    return np.asarray(Image.open(os.path.join(src, f'{name}_{kind}.jpg')).convert('RGB').resize((N, N), Image.LANCZOS)).astype(float) / 255


def even(c):
    """Take out broad light and dark patches, which would show as a grid."""
    from scipy import ndimage
    lum = c.mean(-1)
    broad = ndimage.gaussian_filter(lum, N / 9, mode='wrap')
    return c * (lum.mean() / np.maximum(broad, 0.05))[..., None] ** 0.85


def main(src, out):
    color, normal = [], []
    for name, tint, k, sat in LAYERS:
        c = even(load(src, name, 'diff'))
        m = c.mean((0, 1))
        c = np.clip((m + (c - m) * k) * np.array(tint), 0, 1)
        grey = c @ np.array([0.3, 0.6, 0.1])
        c = np.clip(grey[..., None] + (c - grey[..., None]) * sat, 0, 1)
        n = load(src, name, 'nor_gl')
        h = load(src, name, 'disp')[..., 0]
        h = (h - np.quantile(h, 0.01)) / (np.quantile(h, 0.99) - np.quantile(h, 0.01))
        color.append(c)
        normal.append(np.dstack([n[..., 0], n[..., 1], np.clip(h, 0, 1)]))
        print(f'  {name}: mean {np.round(c.mean((0, 1)), 2)}', flush=True)
    for name, a in (('ground_color', color), ('ground_normal', normal)):
        Image.fromarray((np.concatenate(a) * 255 + 0.5).astype(np.uint8)).save(os.path.join(out, name + '.png'))


if __name__ == '__main__':
    main(*sys.argv[1:3])
