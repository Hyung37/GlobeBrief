"""Builds local globe textures into public/textures (run once; outputs are committed).

Sources:
  NASA Blue Marble Next Generation, April 2004, topography + bathymetry, 21600x10800 (public domain)
    https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry/
    -> earth-day-8k.webp (desktop), earth-day-4k.webp (phones / GPUs without 8k textures), earth-day-2k.webp (first paint)
    Downloaded once (~28 MB) into the system temp folder, not into the repo.
  node_modules/three-globe/example (MIT package):
    earth-topology.png, earth-water.png  - NASA Visible Earth (public domain)
    night-sky.png                        - three-globe example starfield
    clouds/clouds.png                    - from turban/webgl-earth (verify terms before public release)

Run from the repo root:  python scripts/build-textures.py   (needs Pillow)
"""
import tempfile
import urllib.request
from pathlib import Path

from PIL import Image

Image.MAX_IMAGE_PIXELS = None  # the NASA source is 21600x10800

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "node_modules" / "three-globe" / "example"
OUT = ROOT / "public" / "textures"
OUT.mkdir(parents=True, exist_ok=True)

NASA_DAY = (
    "https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/"
    "april/world.topo.bathy.200404.3x21600x10800.jpg"
)


def nasa_source() -> Path:
    cache = Path(tempfile.gettempdir()) / "globebrief-textures" / NASA_DAY.rsplit("/", 1)[1]
    if not cache.exists():
        cache.parent.mkdir(parents=True, exist_ok=True)
        print(f"downloading {NASA_DAY}")
        urllib.request.urlretrieve(NASA_DAY, cache)
    return cache


def report(path: Path, img: Image.Image) -> None:
    print(f"{path.name}: {img.size[0]}x{img.size[1]}, {path.stat().st_size // 1024} KB")


def save_jpg(img: Image.Image, name: str, size: tuple[int, int] | None = None, quality: int = 85) -> None:
    if size:
        img = img.resize(size, Image.LANCZOS)
    path = OUT / name
    img.save(path, "JPEG", quality=quality, optimize=True, progressive=True)
    report(path, img)


def save_webp(img: Image.Image, name: str, size: tuple[int, int], quality: int = 85) -> None:
    img = img.resize(size, Image.LANCZOS)
    path = OUT / name
    img.save(path, "WEBP", quality=quality, method=6)
    report(path, img)


day = Image.open(nasa_source()).convert("RGB")
save_webp(day, "earth-day-8k.webp", (8192, 4096))
save_webp(day, "earth-day-4k.webp", (4096, 2048))
save_webp(day, "earth-day-2k.webp", (2048, 1024), 80)

save_jpg(Image.open(SRC / "img" / "earth-topology.png").convert("L"), "earth-bump-2k.jpg", (2048, 1024), 80)
save_jpg(Image.open(SRC / "img" / "earth-water.png").convert("L"), "earth-water-2k.jpg", (2048, 1024), 80)
save_jpg(Image.open(SRC / "img" / "night-sky.png").convert("RGB"), "night-sky.jpg", quality=80)

# Clouds: keep only coverage as a grayscale alpha map (white clouds tinted in the material).
clouds = Image.open(SRC / "clouds" / "clouds.png").convert("RGBA")
r, g, b, a = clouds.split()
lum = Image.merge("RGB", (r, g, b)).convert("L")
alpha = Image.composite(lum, Image.new("L", clouds.size, 0), a)
save_jpg(alpha, "clouds-alpha-4k.jpg", quality=80)
save_jpg(alpha, "clouds-alpha-2k.jpg", (2048, 1024), 78)
