"""Builds local globe textures into public/textures (run once; outputs are committed).

Sources (node_modules/three-globe/example, MIT package):
  earth-blue-marble.jpg, earth-topology.png, earth-water.png  - NASA Visible Earth / Blue Marble (public domain)
  night-sky.png                                               - three-globe example starfield
  clouds/clouds.png                                           - from turban/webgl-earth (verify terms before public release)

Run from the repo root:  python scripts/build-textures.py   (needs Pillow)
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "node_modules" / "three-globe" / "example"
OUT = ROOT / "public" / "textures"
OUT.mkdir(parents=True, exist_ok=True)


def save(img: Image.Image, name: str, size: tuple[int, int] | None = None, quality: int = 85) -> None:
    if size:
        img = img.resize(size, Image.LANCZOS)
    path = OUT / name
    img.save(path, "JPEG", quality=quality, optimize=True, progressive=True)
    print(f"{name}: {img.size[0]}x{img.size[1]}, {path.stat().st_size // 1024} KB")


day = Image.open(SRC / "img" / "earth-blue-marble.jpg").convert("RGB")
save(day, "earth-day-4k.jpg", quality=88)
save(day, "earth-day-2k.jpg", (2048, 1024))

save(Image.open(SRC / "img" / "earth-topology.png").convert("L"), "earth-bump-2k.jpg", (2048, 1024), 80)
save(Image.open(SRC / "img" / "earth-water.png").convert("L"), "earth-water-2k.jpg", (2048, 1024), 80)
save(Image.open(SRC / "img" / "night-sky.png").convert("RGB"), "night-sky.jpg", quality=80)

# Clouds: keep only coverage as a grayscale alpha map (white clouds tinted in the material).
clouds = Image.open(SRC / "clouds" / "clouds.png").convert("RGBA")
r, g, b, a = clouds.split()
lum = Image.merge("RGB", (r, g, b)).convert("L")
alpha = Image.composite(lum, Image.new("L", clouds.size, 0), a)
save(alpha, "clouds-alpha-2k.jpg", (2048, 1024), 78)
