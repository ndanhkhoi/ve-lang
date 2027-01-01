"""Cuts Gemini's sheets (magenta background) into the small transparent pictures the game shows.

Run: /usr/bin/python3 tools/cut-pictures.py
"""
import os

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../.."))
ITEMS = {
    "seeds": ["giong-muong", "giong-lua", "giong-ot", "giong-khoai", "giong-bap", "giong-dua", "giong-ca", "giong-khom", "phan"],
    "harvest": ["muong", "lua", "ot", "khoai", "bap", "dua", "ca", "khom", "dien_dien"],
    "seeds2": ["giong-cai", "giong-sa", "giong-dua_leo", "giong-ca_chua", "giong-dau_bap", "giong-bi", "dam", "kali", "suc"],
    "harvest2": ["cai", "sa", "dua_leo", "ca_chua", "dau_bap", "bi", "thuoc_sau", "thuoc_ray", "bay_chuot"],
    "signs": ["oc", "ray", "sau", "chuot", "troi-nang", "troi-mua", "troi-dong", "troi-gat", "lich"],
    "fish": ["ca_ro", "ca_loc", "ca_tre", "ca_linh", "tom", "can_cau", "cau_cam", "luoi", "con-nuoc"],
    "things": ["hoe", "can", "sickle", "dua_xiem", "chuoi", "banh_it", "ca_phe", "tien", "gio"],
}


def cut(path):
    """Magenta becomes clear; half-clear edges lose their pink."""
    rgb = np.asarray(Image.open(path).convert("RGB")).astype(np.float32) / 255
    red, green, blue = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    pink = np.minimum(red, blue) - green
    alpha = np.clip(1.12 - pink * 1.5, 0, 1)
    alpha[alpha < .08] = 0
    spill = np.maximum(pink, 0) * (alpha < .995)
    rgb = np.stack([red - spill, green, blue - spill], 2)
    return Image.fromarray((np.concatenate([np.clip(rgb, 0, 1), alpha[..., None]], 2) * 255).astype(np.uint8), "RGBA")


def fit(image, size, margin=.04):
    box = image.getchannel("A").point(lambda a: 255 if a > 40 else 0).getbbox()
    image = image.crop(box)
    room = round(size * (1 - 2 * margin))
    scale = room / max(image.size)
    image = image.resize((max(1, round(image.width * scale)), max(1, round(image.height * scale))), Image.LANCZOS)
    out = Image.new("RGBA", (size, size))
    out.paste(image, ((size - image.width) // 2, (size - image.height) // 2))
    return out


def parts(image, count, down):
    """The separate pieces of a sheet: rows from top to bottom, or the cells of a two by two grid."""
    if down:
        step = image.height / count
        return [image.crop((0, round(i * step), image.width, round((i + 1) * step))) for i in range(count)]
    half = image.width // 2
    return [image.crop((x, y, x + half, y + half)) for y in (0, half) for x in (0, half)]


def trim(image, width):
    """Cuts the clear border off. Slivers of a neighbouring piece can hang into the cell: only the largest block of rows counts."""
    filled = (np.asarray(image.getchannel("A")) > 128).mean(1) > .02
    edges = np.flatnonzero(np.diff(np.concatenate([[0], filled.astype(int), [0]])))
    top, low = max(zip(edges[::2], edges[1::2]), key=lambda run: run[1] - run[0])
    image = image.crop((0, int(top), image.width, int(low)))
    image = image.crop(image.getchannel("A").point(lambda a: 255 if a > 128 else 0).getbbox())
    return image.resize((width, round(image.height * width / image.width)), Image.LANCZOS)


def interface():
    """The frames and planks the menus are built from."""
    target = os.path.join(ROOT, "web/public/ui")
    os.makedirs(target, exist_ok=True)
    source = lambda name: os.path.join(ROOT, "art/ui", name + ".png")
    if os.path.exists(source("panel")):
        trim(cut(source("panel")), 900).save(os.path.join(target, "panel.webp"), quality=84)
    if os.path.exists(source("buttons")):
        for name, piece in zip(("gold", "green", "brown", "grey"), parts(cut(source("buttons")), 4, True)):
            trim(piece, 420).save(os.path.join(target, name + ".webp"), quality=84)
    if os.path.exists(source("slots")):
        for name, piece in zip(("slot", "slot-on", "round", "plate"), parts(cut(source("slots")), 4, False)):
            trim(piece, 480 if name == "plate" else 220).save(os.path.join(target, name + ".webp"), quality=84)
    brand = lambda name: os.path.join(ROOT, "art/brand", name + ".png")
    if os.path.exists(brand("logo")):
        trim(cut(brand("logo")), 900).save(os.path.join(target, "logo.webp"), quality=88)
    # Until the banner drawn from the game is ready, the game scene it is drawn from stands in.
    picture = next((brand(name) for name in ("banner", "scene") if os.path.exists(brand(name))), None)
    if picture:
        wide = Image.open(picture).convert("RGB").resize((1600, 900), Image.LANCZOS)
        wide.save(os.path.join(target, "banner.webp"), quality=80)
        # What people see when the link is shared: the picture with the logo in its quiet corner.
        card = wide.resize((1200, 675), Image.LANCZOS).crop((0, 22, 1200, 652))
        if os.path.exists(brand("logo")):
            logo = trim(cut(brand("logo")), 520)
            card.paste(logo, (40, 46), logo)
        card.save(os.path.join(ROOT, "web/public/share.jpg"), quality=86)
    if os.path.exists(brand("icon")):
        icon = Image.open(brand("icon")).convert("RGB")
        for size in (180, 192, 512):
            icon.resize((size, size), Image.LANCZOS).quantize(200).save(os.path.join(ROOT, "web/public", f"icon-{size}.png"))
        icon.resize((512, 512), Image.LANCZOS).quantize(200).save(os.path.join(ROOT, "web/public/icon-maskable.png"))
    people = os.path.join(ROOT, "web/public/portraits")
    os.makedirs(people, exist_ok=True)
    for file in sorted(os.listdir(source("portraits")[:-4])) if os.path.isdir(source("portraits")[:-4]) else []:
        picture = Image.open(os.path.join(source("portraits")[:-4], file))
        top = picture.getchannel("A").getbbox()[1]
        high = picture.height - top
        wide = round(high * 296 / 344)
        box = picture.getchannel("A").crop((0, top, picture.width, top + high // 3)).getbbox()
        left = min(max((box[0] + box[2] - wide) // 2, 0), picture.width - wide)
        picture.crop((left, top, left + wide, picture.height)).resize((296, 344), Image.LANCZOS).save(os.path.join(people, file[:-4] + ".webp"), quality=86)
    print(sorted(os.listdir(target)), sorted(os.listdir(people)))


if __name__ == "__main__":
    target = os.path.join(ROOT, "web/public/items")
    os.makedirs(target, exist_ok=True)
    interface()
    for sheet, names in ITEMS.items():
        if not os.path.exists(os.path.join(ROOT, "art/items", sheet + ".png")):
            print("missing", sheet)
            continue
        whole = cut(os.path.join(ROOT, "art/items", sheet + ".png"))
        step = whole.width / 3
        for i, name in enumerate(names):
            x, y = i % 3 * step, i // 3 * step
            fit(whole.crop((round(x), round(y), round(x + step), round(y + step))), 144).save(os.path.join(target, name + ".webp"), quality=86)
    print(len(os.listdir(target)), "pictures")
