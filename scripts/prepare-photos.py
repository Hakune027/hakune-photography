from pathlib import Path

from PIL import Image, ImageOps


SOURCE = Path(r"C:\Users\Hakune\Downloads")
DESTINATION = Path(__file__).resolve().parents[1] / "public" / "photos"
FILES = [
    "IMG_20260617_135636.jpg",
    "IMG20260617150511.jpg",
    "IMG_20260701_203402.jpg",
    "IMG_20260702_194511.jpg",
    "IMG_20260702_194547.jpg",
    "IMG_20260703_153031.jpg",
    "IMG_20260703_154436.jpg",
    "IMG_20260703_184711.jpg",
    "IMG_20260703_184727.jpg",
    "IMG_20260705_171426.jpg",
    "IMG_20260710_183308.jpg",
    "IMG_20260712_192947.jpg",
    "IMG_20260712_193022.jpg",
    "IMG_20260712_200237.jpg",
    "IMG_20260716_193654.jpg",
    "IMG_20260730_184206.jpg",
    "IMG_20260730_184401.jpg",
    "IMG_20260730_184918.jpg",
]


def main() -> None:
    DESTINATION.mkdir(parents=True, exist_ok=True)

    for index, filename in enumerate(FILES, start=1):
        source = SOURCE / filename
        destination = DESTINATION / f"{index:02}.webp"

        with Image.open(source) as opened:
            image = ImageOps.exif_transpose(opened).convert("RGB")
            image.thumbnail((2400, 2400), Image.Resampling.LANCZOS)
            image.save(destination, "WEBP", quality=88, method=6)
            print(
                f"{index:02}  {filename:<28}  "
                f"{image.width:>4}x{image.height:<4}  {destination.stat().st_size:>9} bytes"
            )


if __name__ == "__main__":
    main()
