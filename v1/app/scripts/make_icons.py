"""Generates the PWA / home-screen icons into ../public.

Run once (or after changing the design):  python scripts/make_icons.py
Needs Pillow. The icon: a dark tile, a tilted orbit ring and a bright "planet".
"""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "public"
BG = (11, 13, 18)
RING = (124, 140, 255)
PLANET = (255, 176, 92)
CORE = (233, 236, 242)


def draw(size: int, pad_ratio: float) -> Image.Image:
    s = size * 4  # supersample for smooth edges
    img = Image.new("RGB", (s, s), BG)
    d = ImageDraw.Draw(img)
    pad = s * pad_ratio
    inner = s - 2 * pad
    cx = cy = s / 2
    # orbit ring (ellipse)
    rx, ry = inner * 0.42, inner * 0.24
    w = max(2, int(inner * 0.035))
    d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], outline=RING, width=w)
    # core
    r = inner * 0.13
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=CORE)
    # planet on the ring
    px, py = cx + rx * 0.72, cy - ry * 0.69
    pr = inner * 0.075
    d.ellipse([px - pr, py - pr, px + pr, py + pr], fill=PLANET)
    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    draw(192, 0.08).save(OUT / "icon-192.png")
    draw(512, 0.08).save(OUT / "icon-512.png")
    draw(512, 0.2).save(OUT / "icon-maskable-512.png")
    draw(180, 0.1).save(OUT / "apple-touch-icon.png")
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
        '<rect width="64" height="64" rx="14" fill="#0b0d12"/>'
        '<ellipse cx="32" cy="32" rx="22" ry="12.5" fill="none" stroke="#7c8cff" stroke-width="2.4"/>'
        '<circle cx="32" cy="32" r="7" fill="#e9ecf2"/>'
        '<circle cx="47.8" cy="23.4" r="4" fill="#ffb05c"/></svg>'
    )
    (OUT / "icon.svg").write_text(svg, encoding="utf-8")
    print("icons written to", OUT)


if __name__ == "__main__":
    main()
