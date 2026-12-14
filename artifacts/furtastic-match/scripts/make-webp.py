#!/usr/bin/env python3
"""Make small WebP copies of the site's PNG images (fix batch 2, 2026-12-14).

The original PNGs stay in the repo untouched. This writes resized WebP files
next to them, which the site serves through srcset so phones get small files.
Run it again after adding or replacing an image:

    python3 scripts/make-webp.py

Breed photos:   public/breeds/<slug>.png -> public/breeds/w/<slug>-<width>.webp
Illustrations:  src/assets/illustrations/<name>.png -> <name>-<width>.webp
The widths must match BREED_WIDTHS in src/components/BreedImage.tsx and the
imports in the pages that use each illustration.
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
BREED_WIDTHS = [96, 256, 512, 800]
ILLUSTRATIONS = {
    "breeders-hero-puppies": [900, 1800],
    "quiz-transition-puppy": [440, 660],
    "results-wildcard-terrier": [96, 144],
}
QUALITY = 82


def save(src, width, dest):
    im = Image.open(src)
    im = im.convert("RGBA") if im.mode in ("RGBA", "LA", "P") else im.convert("RGB")
    w = min(width, im.width)
    h = round(im.height * w / im.width)
    im.resize((w, h), Image.LANCZOS).save(dest, "WEBP", quality=QUALITY, method=6)
    return dest.stat().st_size


def main():
    total_in = total_out = 0
    out_dir = ROOT / "public/breeds/w"
    out_dir.mkdir(exist_ok=True)
    for png in sorted((ROOT / "public/breeds").glob("*.png")):
        total_in += png.stat().st_size
        for w in BREED_WIDTHS:
            size = save(png, w, out_dir / f"{png.stem}-{w}.webp")
            if w == 256:
                total_out += size
    ill = ROOT / "src/assets/illustrations"
    for name, widths in ILLUSTRATIONS.items():
        for w in widths:
            save(ill / f"{name}.png", w, ill / f"{name}-{w}.webp")
    print(f"breed PNGs {total_in/1e6:.1f} MB; the 256px WebP set is {total_out/1e6:.2f} MB")


if __name__ == "__main__":
    main()
