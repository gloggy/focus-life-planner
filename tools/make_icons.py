"""Build the פוקוס app icons from assets/logo.png.

The second logo is a full-bleed illustration on a pale blue plate rather than
a mark on a disc, so it is cropped square and kept square — masking it to a
circle would cut the tail feathers off.
"""
from PIL import Image, ImageDraw, ImageFilter
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "assets", "logo.png")
OUT = os.path.join(ROOT, "public", "icons")

im = Image.open(SRC).convert("RGB")
w, h = im.size
print("source", w, h)

# Learn the plate colour from the corners, then find the art by looking for
# pixels that differ from it. Sampling beats a hard-coded threshold here: this
# background is a pale blue, not the near-neutral the first logo had.
corners = [im.getpixel(p) for p in ((3, 3), (w - 4, 3), (3, h - 4), (w - 4, h - 4))]
BG = tuple(sum(c[i] for c in corners) // len(corners) for i in range(3))
print("corners", corners, "->", BG)

# The plate is a blue gradient, light everywhere: corner-to-corner it shifts by
# ~50, which is more than any "differs from the background" threshold can
# survive. Brightness is the clean separator instead — the plate never drops
# below ~205, the illustration's outlines and greens are far darker.
px = im.load()
minx, miny, maxx, maxy = w, h, 0, 0
for y in range(0, h, 2):
    for x in range(0, w, 2):
        r, g, b = px[x, y]
        if (r + g + b) / 3 < 195:
            if x < minx: minx = x
            if y < miny: miny = y
            if x > maxx: maxx = x
            if y > maxy: maxy = y
print("bbox", minx, miny, maxx, maxy)

# Square crop around the art with a little air. Kept inside the image so the
# plate's own gradient carries through instead of a flat fill seam.
cx, cy = (minx + maxx) / 2, (miny + maxy) / 2
side = min(w, h, int(max(maxx - minx, maxy - miny) * 1.10))
l = int(min(max(0, cx - side / 2), w - side))
t = int(min(max(0, cy - side / 2), h - side))
logo = im.crop((l, t, l + side, t + side))
print("cropped", logo.size, "at", l, t)


def square(size, pad_ratio, radius_ratio=0.0):
    """The art on its plate, optionally with rounded corners."""
    canvas = Image.new("RGBA", (size, size), BG + (255,))
    inner = int(size * (1 - pad_ratio * 2))
    art = logo.resize((inner, inner), Image.LANCZOS)
    off = (size - inner) // 2
    canvas.paste(art, (off, off))
    if not radius_ratio:
        return canvas
    rad = int(size * radius_ratio)
    mask = Image.new("L", (size * 4, size * 4), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (0, 0, size * 4 - 1, size * 4 - 1), radius=rad * 4, fill=255
    )
    mask = mask.resize((size, size), Image.LANCZOS).filter(ImageFilter.GaussianBlur(0.4))
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(canvas, (0, 0), mask)
    return out


# --- PWA icons -------------------------------------------------------------
# "any" icons: full bleed, the OS applies its own rounding.
square(192, 0.0).save(os.path.join(OUT, "icon-192.png"))
square(512, 0.0).save(os.path.join(OUT, "icon-512.png"))
# maskable: keep everything inside the 80% safe zone.
square(512, 0.14).save(os.path.join(OUT, "maskable-512.png"))
# iOS home screen: iOS rounds it itself, and a solid plate avoids the black box
# some versions draw behind transparent art.
square(180, 0.0).convert("RGB").save(os.path.join(OUT, "apple-touch-icon.png"))
square(32, 0.0).convert("RGB").save(os.path.join(OUT, "favicon-32.png"))

# --- in-app mark (drawer) — a squircle, so the tail is not clipped ---------
square(256, 0.0, radius_ratio=0.28).save(os.path.join(OUT, "logo.png"))

# --- notification badge: monochrome silhouette ----------------------------
# Android tints this flat, so it has to be a shape, not the illustration.
badge = Image.new("RGBA", (96, 96), (0, 0, 0, 0))
mask = Image.new("L", (96 * 4, 96 * 4), 0)
ImageDraw.Draw(mask).ellipse((0, 0, 96 * 4 - 1, 96 * 4 - 1), fill=255)
mask = mask.resize((96, 96), Image.LANCZOS)
badge.paste(Image.new("RGBA", (96, 96), (255, 255, 255, 255)), (0, 0), mask)
badge.save(os.path.join(OUT, "badge.png"))

for f in sorted(os.listdir(OUT)):
    print(f, os.path.getsize(os.path.join(OUT, f)))
