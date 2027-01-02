"""Cuts the plants out of Gemini's design sheets (art/design) and packs them into two pictures for the game.

Usage: /usr/bin/python3 -W ignore web/tools/cut-plants.py    writes web/public/plants/*.webp and web/src/gfx/plant-atlas.json
The sheets have a plain grey background; plants are told from it by colour, so gaps between leaves come out clean.
"""
import json
import os

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
DESIGN = os.path.join(ROOT, "art/design")
# name: sheet, box in shares of the sheet (x, y, w, h), share of the height that is the heap of soil under it
CROPS = {
    "muong": ("crops-1", (0.02, 0.1, 0.25, 0.45), 0.1), "lua": ("crops-1", (0.27, 0.06, 0.24, 0.49), 0.12), "cai": ("crops-1", (0.5, 0.12, 0.23, 0.43), 0.16),
    "sa": ("crops-1", (0.735, 0.08, 0.265, 0.47), 0.12), "khoai": ("crops-1", (0.06, 0.64, 0.295, 0.34), 0.05), "dua": ("crops-1", (0.36, 0.64, 0.3, 0.32), 0.03),
    "dua_leo": ("crops-1", (0.67, 0.5, 0.18, 0.48), 0.13),
    "bap": ("crops-2", (0.16, 0.03, 0.18, 0.53), 0.1), "bi": ("crops-2", (0.34, 0.27, 0.315, 0.29), 0.06), "ca": ("crops-2", (0.66, 0.13, 0.23, 0.43), 0.15),
    "ot": ("crops-2", (0.03, 0.55, 0.23, 0.44), 0.16), "ca_chua": ("crops-2", (0.28, 0.5, 0.21, 0.48), 0.13), "dau_bap": ("crops-2", (0.5, 0.53, 0.23, 0.45), 0.15), "khom": ("crops-2", (0.735, 0.53, 0.26, 0.45), 0.14),
}
TREES = {
    "coconut": ("palms", (0.02, 0.05, 0.3, 0.9), 0.03), "areca": ("palms", (0.3, 0.08, 0.21, 0.86), 0.03), "nipa": ("palms", (0.455, 0.45, 0.27, 0.49), 0.03),
    "banana": ("palms", (0.695, 0.25, 0.28, 0.68), 0.03), "bank": ("water-plants", (0.1, 0.02, 0.8, 0.96), 0.08), "apricot": ("trees", (0.05, 0.03, 0.9, 0.93), 0.03),
    "tram": ("tram-cut", (0, 0, 1, 1), 0),
}


def cut(sheet, box, soil):
    picture = Image.open(os.path.join(DESIGN, sheet + ".png"))
    if picture.mode == "RGBA":  # cut out already: pale bark has too little colour to be told from grey paper
        return picture.crop(picture.getchannel("A").point(lambda v: 255 if v > 128 else 0).getbbox())
    picture = picture.convert("RGB")
    w, h = picture.size
    picture = picture.crop((int(box[0] * w), int(box[1] * h), int((box[0] + box[2]) * w), int((box[1] + box[3]) * h)))
    a = np.asarray(picture).astype(np.float32) / 255
    top, low = a.max(axis=2), a.min(axis=2)
    colour = (top - low) / np.maximum(top, 0.02)
    # Grey of any brightness is paper or shadow; leaves, straw and fruit have colour; deep gaps inside a plant are dark.
    soft = np.clip((colour - 0.1) / 0.1, 0, 1)
    soft = np.maximum(soft, np.clip((0.3 - top) / 0.08, 0, 1))
    if sheet == "water-plants":  # pale plumes have little colour of their own
        soft = np.maximum(soft, np.clip((colour - 0.055) / 0.06, 0, 1))
    rows = np.linspace(0, 1, a.shape[0])[:, None]
    solid = soft > 0.5
    labels, count = ndimage.label(ndimage.binary_dilation(solid, iterations=3))
    sizes = ndimage.sum(solid, labels, range(1, count + 1))
    soft *= np.isin(labels, 1 + np.flatnonzero(sizes > max(sizes) * 0.02))
    # The heap of soil: brown and dark, near the foot of the plant.
    used = np.flatnonzero((soft > 0.5).any(axis=1))
    foot, crown = used[-1], used[0]
    line = foot - (foot - crown) * soil * 1.7
    brown = (a[..., 0] > a[..., 1] * 1.06) & (top < 0.5) & (colour < 0.72)
    soft[(np.arange(a.shape[0])[:, None] > line) & brown] = 0
    soft[int(foot - (foot - crown) * soil * 0.35):] = 0
    # What the heap leaves behind, and bits of the neighbours on the sheet.
    solid = soft > 0.5
    labels, count = ndimage.label(ndimage.binary_dilation(solid, iterations=2))
    sizes = ndimage.sum(solid, labels, range(1, count + 1))
    soft *= np.isin(labels, 1 + np.flatnonzero(sizes > max(sizes) * 0.05))
    # Colour runs out past the edge, so no pale rim shows in the distance.
    _, (r, c) = ndimage.distance_transform_edt(soft < 0.85, return_indices=True)
    rgba = np.dstack([a[r, c], soft])
    out = Image.fromarray((rgba * 255).astype(np.uint8), "RGBA")
    return out.crop(Image.fromarray(((soft > 0.5) * 255).astype(np.uint8)).getbbox())


def pack(items, name, width, height, cells):
    """Each plant gets a cell of the same size, standing at the bottom middle, as large as fits."""
    across, down = cells
    sheet = np.zeros((height, width, 4), np.float32)
    w, h = width // across, height // down
    places = {}
    for i, (key, spec) in enumerate(items.items()):
        picture = cut(*spec)
        scale = min((w - 8) / picture.width, (h - 6) / picture.height)
        # Scaled with the colour and the shape apart, so the empty parts keep their run-out colour.
        size = (max(1, round(picture.width * scale)), max(1, round(picture.height * scale)))
        small = picture.resize(size, Image.LANCZOS)
        x, y = (i % across) * w + (w - size[0]) // 2, (i // across + 1) * h - size[1] - 2
        sheet[y:y + size[1], x:x + size[0]] = np.asarray(small)
        places[key] = [round(v, 5) for v in (x / width, 1 - (y + size[1]) / height, (x + size[0]) / width, 1 - y / height)] + [round(size[0] / size[1], 3)]
    empty = sheet[..., 3] < 8
    _, (r, c) = ndimage.distance_transform_edt(empty, return_indices=True)
    sheet[..., :3] = sheet[r, c, :3]
    folder = os.path.join(ROOT, "web/public/plants")
    os.makedirs(folder, exist_ok=True)
    Image.fromarray(sheet.astype(np.uint8), "RGBA").save(os.path.join(folder, name + ".webp"), quality=86, exact=True, method=6)
    return places


if __name__ == "__main__":
    atlas = {"crops": pack(CROPS, "crops", 2048, 2048, (4, 4)), "trees": pack(TREES, "trees", 2736, 2048, (4, 2))}
    with open(os.path.join(ROOT, "web/src/gfx/plant-atlas.json"), "w") as f:
        json.dump(atlas, f, indent=1)
    print("plants", {k: len(v) for k, v in atlas.items()})
