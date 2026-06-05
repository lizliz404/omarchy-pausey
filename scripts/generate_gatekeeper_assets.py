#!/usr/bin/env python3
"""Generate original Pausey gatekeeper WebM assets.

This intentionally does not use Cat Gatekeeper's videos or icons. It creates a
simple original guardian character with Pillow, then encodes VP9 WebM via ffmpeg.
"""

from __future__ import annotations

import math
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "public" / "gatekeepers"
WIDTH = 1280
HEIGHT = 720
FPS = 24

BG = (16, 13, 18, 255)
CREAM = (248, 221, 178, 255)
CORAL = (239, 116, 78, 255)
DARK = (35, 18, 16, 255)
MINT = (145, 236, 187, 255)
GOLD = (255, 205, 112, 255)
SHADOW = (0, 0, 0, 130)


def ease_out_cubic(t: float) -> float:
    return 1 - (1 - t) ** 3


def draw_background(draw: ImageDraw.ImageDraw, pulse: float) -> None:
    draw.rectangle((0, 0, WIDTH, HEIGHT), fill=BG)
    for cx, cy, radius, color in [
        (260, 140, 360, (115, 52, 42, int(95 + 25 * pulse))),
        (1030, 110, 330, (37, 76, 96, int(80 + 20 * pulse))),
        (980, 650, 420, (40, 91, 74, int(70 + 20 * pulse))),
    ]:
        layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
        ld = ImageDraw.Draw(layer)
        ld.ellipse((cx - radius, cy - radius, cx + radius, cy + radius), fill=color)
        blurred = layer.filter(ImageFilter.GaussianBlur(radius=90))
        draw._image.alpha_composite(blurred)


def draw_guardian(base: Image.Image, x: float, y: float, scale: float, blink: float, paw: float) -> None:
    layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)

    def p(px: float, py: float) -> tuple[float, float]:
        return (x + px * scale, y + py * scale)

    # shadow
    d.ellipse((x - 250 * scale, y + 205 * scale, x + 260 * scale, y + 285 * scale), fill=SHADOW)

    # tail
    d.arc((x + 95 * scale, y + 60 * scale, x + 280 * scale, y + 242 * scale), 260, 80, fill=CORAL, width=max(10, int(24 * scale)))

    # ears
    d.polygon([p(-145, -155), p(-255, 20), p(-65, -15)], fill=CORAL)
    d.polygon([p(145, -155), p(65, -15), p(255, 20)], fill=CORAL)
    d.polygon([p(-145, -105), p(-205, 2), p(-90, -18)], fill=(255, 166, 116, 255))
    d.polygon([p(145, -105), p(90, -18), p(205, 2)], fill=(255, 166, 116, 255))

    # body/head blob
    d.rounded_rectangle((x - 230 * scale, y - 30 * scale, x + 230 * scale, y + 245 * scale), radius=int(130 * scale), fill=CREAM)
    d.rounded_rectangle((x - 225 * scale, y - 20 * scale, x + 225 * scale, y + 235 * scale), radius=int(126 * scale), outline=(255, 255, 255, 55), width=max(2, int(4 * scale)))

    # face patch
    d.ellipse((x - 150 * scale, y + 18 * scale, x + 150 * scale, y + 180 * scale), fill=(255, 188, 121, 255))

    eye_h = max(4 * scale, (18 * (1 - blink)) * scale)
    d.ellipse((x - 78 * scale, y + 70 * scale - eye_h, x - 34 * scale, y + 70 * scale + eye_h), fill=DARK)
    d.ellipse((x + 34 * scale, y + 70 * scale - eye_h, x + 78 * scale, y + 70 * scale + eye_h), fill=DARK)
    d.text((x - 21 * scale, y + 102 * scale), "ω", fill=DARK, anchor="mm")

    # raised paw / stop gesture
    paw_y = y + (82 - 34 * paw) * scale
    d.rounded_rectangle((x - 250 * scale, paw_y - 35 * scale, x - 118 * scale, paw_y + 88 * scale), radius=int(52 * scale), fill=CORAL)
    d.ellipse((x - 245 * scale, paw_y - 72 * scale, x - 110 * scale, paw_y + 62 * scale), fill=(255, 180, 122, 255))
    d.rectangle((x - 223 * scale, paw_y - 32 * scale, x - 132 * scale, paw_y - 15 * scale), fill=DARK)
    d.rounded_rectangle((x - 214 * scale, paw_y - 18 * scale, x - 140 * scale, paw_y + 16 * scale), radius=int(14 * scale), outline=DARK, width=max(3, int(5 * scale)))

    # pause badge
    bx, by = x + 135 * scale, y - 10 * scale
    d.ellipse((bx - 52 * scale, by - 52 * scale, bx + 52 * scale, by + 52 * scale), fill=MINT)
    d.rounded_rectangle((bx - 19 * scale, by - 26 * scale, bx - 5 * scale, by + 26 * scale), radius=int(5 * scale), fill=DARK)
    d.rounded_rectangle((bx + 7 * scale, by - 26 * scale, bx + 21 * scale, by + 26 * scale), radius=int(5 * scale), fill=DARK)

    # tiny floor label
    d.rounded_rectangle((x - 150 * scale, y + 255 * scale, x + 150 * scale, y + 303 * scale), radius=int(24 * scale), fill=(0, 0, 0, 125))
    d.text((x, y + 278 * scale), "PAUSEY SAYS: BREAK", fill=GOLD, anchor="mm")

    base.alpha_composite(layer)


def render_frame(path: Path, frame: int, total: int, mode: str) -> None:
    t = frame / max(1, total - 1)
    pulse = 0.5 + 0.5 * math.sin(t * math.tau)
    img = Image.new("RGBA", (WIDTH, HEIGHT), BG)
    draw = ImageDraw.Draw(img)
    draw_background(draw, pulse)

    if mode == "entry":
        e = ease_out_cubic(t)
        x = WIDTH + 380 - e * 760
        scale = 0.9 + 0.12 * e
        paw = min(1.0, e * 1.35)
    else:
        bob = math.sin(t * math.tau) * 10
        x = WIDTH * 0.67
        scale = 1.02 + math.sin(t * math.tau) * 0.012
        paw = 0.88 + 0.08 * math.sin(t * math.tau)
        draw.rounded_rectangle((64, 56, 430, 164), radius=32, fill=(0, 0, 0, 120), outline=(255, 255, 255, 32), width=2)
        draw.text((92, 104), "stay away from the keyboard", fill=(255, 239, 220, 255))
        draw.text((92, 140), "real rest is counting", fill=GOLD)
        # y is set below with bob
        y = 342 + bob
        blink = 1 if 0.46 < t < 0.5 else 0
        draw_guardian(img, x, y, scale, blink, paw)
        img.convert("RGB").save(path, quality=92)
        return

    blink = 1 if 0.66 < t < 0.69 else 0
    draw_guardian(img, x, 350, scale, blink, paw)
    img.convert("RGB").save(path, quality=92)


def encode_video(frames_dir: Path, out_path: Path) -> None:
    cmd = [
        "ffmpeg",
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-framerate",
        str(FPS),
        "-i",
        str(frames_dir / "%04d.png"),
        "-c:v",
        "libvpx-vp9",
        "-pix_fmt",
        "yuva420p",
        "-b:v",
        "0",
        "-crf",
        "34",
        "-an",
        str(out_path),
    ]
    subprocess.run(cmd, check=True)


def build_asset(name: str, mode: str, seconds: float) -> None:
    total = int(FPS * seconds)
    with tempfile.TemporaryDirectory(prefix=f"pausey-{mode}-") as tmp:
        frames = Path(tmp)
        for frame in range(total):
            render_frame(frames / f"{frame + 1:04d}.png", frame, total, mode)
        encode_video(frames, OUT_DIR / name)


def main() -> None:
    if not shutil.which("ffmpeg"):
        raise SystemExit("ffmpeg is required to generate gatekeeper assets")
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    build_asset("pausey-entry.webm", "entry", 2.8)
    build_asset("pausey-loop.webm", "loop", 2.0)
    for file in sorted(OUT_DIR.glob("*.webm")):
        print(f"generated {file.relative_to(ROOT)} {file.stat().st_size} bytes")


if __name__ == "__main__":
    main()
