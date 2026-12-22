"""Builds the forest scene layers from the tree photo (run once; outputs are committed).

  python3 tools/build_scene.py tools/source-tree.webp scene

Outputs (world = 3600 x 1080 units, the photo occupies x 1000..2600):
  tree.webp    main photo 1920x1280 with transparent sky and feathered side edges
  forest.webp  the surrounding forest at 2/3 scale (2400x720), transparent sky
Sky is cut out so the live sky (time of day / weather) shows through.
"""
import sys
import numpy as np
from PIL import Image, ImageFilter, ImageEnhance

src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGB")
a = np.asarray(im).astype(np.float32)
r, g, b = a[..., 0], a[..., 1], a[..., 2]
H, W = r.shape
mx = a.max(-1); mn = a.min(-1); sat = (mx - mn) / (mx + 1e-3)
yy = np.arange(H)[:, None] / H * np.ones((1, W))
green = (g > b + 28) & (g > r - 8)
blue = (b > r + 12) & (b >= g - 4) & (mx > 120) & (yy < 0.72)
bright = (mx > 185) & (~green) & (sat < 0.45)
# bright, non-green pixels are sky above 42% height, fading out by 55% (horizon haze)
ramp = np.clip((0.55 - yy) / 0.13, 0, 1)
sky = np.maximum(blue.astype(np.float32), bright * ramp)
m = Image.fromarray((sky * 255).astype(np.uint8))
m = m.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.2))
alpha = 1 - np.asarray(m).astype(np.float32) / 255

def side_feather(w, h, px_left, px_right):
    x = np.arange(w)[None, :] * np.ones((h, 1))
    f = np.ones((h, w), np.float32)
    if px_left: f = np.minimum(f, np.clip(x / px_left, 0, 1))
    if px_right: f = np.minimum(f, np.clip((w - 1 - x) / px_right, 0, 1))
    return f ** 1.3

# main tree: feather 13% of each side so it melts into the forest
main_a = alpha * side_feather(W, H, int(W * 0.13), int(W * 0.13))
rgba = np.dstack([a, main_a * 255]).astype(np.uint8)
Image.fromarray(rgba, "RGBA").save(f"{out}/tree.webp", "WEBP", quality=74, method=6)

# ---- forest around it (2/3 scale) ----
S = 2 / 3
FW, FH = int(3600 * S), int(1080 * S)
canvas = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
cut = Image.fromarray(np.dstack([a, alpha * 255]).astype(np.uint8), "RGBA")

def variant(img, flip, bright, color, haze=0.0, haze_rgb=(196, 204, 178)):
    v = img.transpose(Image.FLIP_LEFT_RIGHT) if flip else img.copy()
    rgb, al = v.convert("RGB"), v.getchannel("A")
    rgb = ImageEnhance.Brightness(rgb).enhance(bright)
    rgb = ImageEnhance.Color(rgb).enhance(color)
    if haze:
        rgb = Image.blend(rgb, Image.new("RGB", rgb.size, haze_rgb), haze)
    v = rgb.convert("RGBA"); v.putalpha(al)
    return v

def place(img, cx, base_y, height, fl=0.18, fr=0.18, top_fade=0.0):
    """cx, base_y, height in world units."""
    global canvas
    h = int(height * S); w = int(img.width * h / img.height)
    t = img.resize((w, h), Image.LANCZOS)
    al = np.asarray(t.getchannel("A")).astype(np.float32) / 255
    al *= side_feather(w, h, int(w * fl), int(w * fr))
    if top_fade:
        yv = np.arange(h)[:, None] / h * np.ones((1, w))
        al *= np.clip(yv / top_fade, 0, 1)
    t.putalpha(Image.fromarray((al * 255).astype(np.uint8)))
    canvas.alpha_composite(t, (int(cx * S - w / 2), int(base_y * S - h)))

# far tree line (hazy, small), two staggered rows
rng = np.random.default_rng(7)
crown = cut.crop((0, 0, W, int(H * 0.66)))  # crown + trunk, no foreground meadow
for row, (n, hgt, base, haze, br) in enumerate([(13, 330, 720, 0.55, 1.0), (10, 430, 760, 0.38, 0.92)]):
    for i in range(n):
        cx = (i + 0.5) / n * 3600 + rng.uniform(-90, 90)
        v = variant(crown, rng.random() < 0.5, br, rng.uniform(0.7, 0.95), haze)
        place(v, cx, base + rng.uniform(-15, 15), hgt * rng.uniform(0.85, 1.15), 0.12, 0.12, top_fade=0.12)

# meadow band under the far trees (from the photo's distant field)
field = Image.fromarray(a[int(H * 0.58):int(H * 0.72)].astype(np.uint8)).convert("RGBA")
fh = int(0.14 * 1080 * S); fw = int(field.width * fh / field.height)
field = field.resize((fw, fh), Image.LANCZOS)
for i, x in enumerate(range(-fw // 3, FW, fw * 2 // 3)):
    f = field.transpose(Image.FLIP_LEFT_RIGHT) if i % 2 else field
    fa = np.ones((fh, fw), np.float32) * side_feather(fw, fh, fw // 4, fw // 4)
    yv = np.arange(fh)[:, None] / fh * np.ones((1, fw)); fa *= np.clip(yv / 0.25, 0, 1)
    f = f.copy(); f.putalpha(Image.fromarray((fa * 255).astype(np.uint8)))
    canvas.alpha_composite(f, (x, int(0.6 * 1080 * S)))

# continuous ground: blurred, darker copies of the photo's lower half across the whole width,
# so nothing below the horizon is ever see-through
low = Image.fromarray(a[int(H * 0.6):].astype(np.uint8))
lh = int(0.42 * 1080 * S) + 4; lw = int(low.width * lh / low.height)
low = ImageEnhance.Brightness(low.resize((lw, lh), Image.LANCZOS).filter(ImageFilter.GaussianBlur(5))).enhance(0.82)
base = Image.new("RGBA", (FW, lh))
for i, x in enumerate(range(-lw // 4, FW, lw * 3 // 4)):
    base.paste(low.transpose(Image.FLIP_LEFT_RIGHT) if i % 2 else low, (x, 0))
ba = np.ones((lh, FW), np.float32); yv = np.arange(lh)[:, None] / lh * np.ones((1, FW)); ba *= np.clip(yv / 0.18, 0, 1)
base.putalpha(Image.fromarray((ba * 255).astype(np.uint8)))
under = Image.new("RGBA", (FW, FH)); under.alpha_composite(base, (0, FH - lh))
under.alpha_composite(canvas); canvas = under

# two big trees in the foreground shade, framing the main tree (closer = larger, darker)
left = variant(cut, True, 0.62, 0.8)
right = variant(cut, False, 0.6, 0.78)
place(left, 120, 1110, 1380, 0.0, 0.05)
place(right, 3480, 1110, 1380, 0.05, 0.0)
canvas.save(f"{out}/forest.webp", "WEBP", quality=72, method=6)
prev = Image.new("RGBA", (FW, FH), (120, 170, 220, 255)); prev.alpha_composite(canvas)
main_small = Image.open(f"{out}/tree.webp").resize((int(1600 * S), int(1080 * S)), Image.LANCZOS)
prev.alpha_composite(main_small, (int(1000 * S), 0))
prev.convert("RGB").save(f"{out}/../preview-scene.jpg", quality=80)
print("ok", canvas.size)
