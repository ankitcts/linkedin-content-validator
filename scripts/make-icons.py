#!/usr/bin/env python3
"""Generate the Chrome extension icon set (16/32/48/128) for
"Authenticity Notes for LinkedIn".

The mark is the same shield used by the in-feed context card — the geometry
below is a literal transcription of the `d` attribute in `shieldIcon()` in
`src/content/card.js`, flattened from its two cubic beziers into a polygon so
Pillow can fill it. Colours come from the `CARD_CSS` design tokens in the same
file (accent `#0a66c2`, dark surface `#1b2027`).

No SVG rasteriser is required: everything is drawn with Pillow's ImageDraw at
an ~8-64x supersample and downsampled with LANCZOS, which is what produces the
clean anti-aliased edges at 16px.

Three candidate directions are produced:

  solid    Solid LinkedIn-blue shield, white checkmark. Transparent background.
  outline  Line-art shield + check, blue stroke. Transparent background.
  badge    Rounded blue tile with a white shield knocked out, plus "note lines"
           (the context/note motif). Carries its own background, so it is
           immune to the toolbar's theme.

Every size is drawn from per-size parameters rather than downscaled from the
128px art: at 16px the original checkmark geometry collapses to ~1.4px arms, so
the 16px (and 32px, for the badge) versions are deliberately simplified.

Usage
-----
    python3 scripts/make-icons.py --out-dir <dir>          # all candidates
    python3 scripts/make-icons.py --install solid          # write src/assets/icons
    python3 scripts/make-icons.py --contact-sheet <path>   # preview PNG
"""

from __future__ import annotations

import argparse
import os
import shutil

from PIL import Image, ImageDraw, ImageFont

# --------------------------------------------------------------------------
# Design tokens (src/content/card.js -> CARD_CSS)
# --------------------------------------------------------------------------
ACCENT = (10, 102, 194, 255)  # --accent, light theme  #0a66c2
ACCENT_DARK = (108, 176, 240, 255)  # --accent, dark theme   #6cb0f0 (preview only)
WHITE = (255, 255, 255, 255)
CARD_BG_LIGHT = (255, 255, 255, 255)  # --bg light  #ffffff
CARD_BG_DARK = (27, 32, 39, 255)  # --bg dark   #1b2027
TOOLBAR_LIGHT = (222, 225, 230, 255)  # Chrome light toolbar
TOOLBAR_DARK = (41, 42, 45, 255)  # Chrome dark toolbar

SIZES = (16, 32, 48, 128)

# --------------------------------------------------------------------------
# Geometry, in the card's 24x24 viewBox
# --------------------------------------------------------------------------


def _cubic(p0, p1, p2, p3, steps=64):
    """Flatten one cubic bezier to a list of points (p0 excluded)."""
    out = []
    for i in range(1, steps + 1):
        t = i / steps
        u = 1.0 - t
        x = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0]
        y = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]
        out.append((x, y))
    return out


def _shield_outline():
    """M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3Z"""
    pts = [(12.0, 2.0), (4.0, 5.0), (4.0, 11.0)]
    pts += _cubic((4.0, 11.0), (4.0, 16.0), (7.4, 20.4), (12.0, 22.0))
    pts += _cubic((12.0, 22.0), (16.6, 20.4), (20.0, 16.0), (20.0, 11.0))
    pts += [(20.0, 5.0)]
    return pts


SHIELD = _shield_outline()
SHIELD_BBOX = (4.0, 2.0, 20.0, 22.0)  # x0, y0, x1, y1 -> 16 wide x 20 tall

# "m-1 14-3.5-3.5 1.4-1.4L11 13.2l4.1-4.1 1.4 1.4L11 16Z" relative to (12,2).
CHECK_FILLED = [
    (11.0, 16.0),
    (7.5, 12.5),
    (8.9, 11.1),
    (11.0, 13.2),
    (15.1, 9.1),
    (16.5, 10.5),
]

# Simplified two-segment checkmark used where the filled geometry would drop
# below ~2px of arm width. Same visual centre, drawn as a round-joined stroke.
CHECK_STROKE = [(7.9, 12.4), (10.8, 15.3), (16.1, 9.6)]


# --------------------------------------------------------------------------
# Drawing helpers
# --------------------------------------------------------------------------


def _mapper(canvas, height_frac, cx=0.5, cy=0.5):
    """Return fn mapping viewBox coords -> canvas px, mark centred and scaled
    so the shield's 20-unit height occupies `height_frac` of the canvas."""
    scale = height_frac * canvas / (SHIELD_BBOX[3] - SHIELD_BBOX[1])
    ox = cx * canvas - 12.0 * scale
    oy = cy * canvas - 12.0 * scale

    def f(p):
        return (ox + p[0] * scale, oy + p[1] * scale)

    return f, scale


def _stroke(draw, pts, color, width, close=False):
    seq = list(pts) + ([pts[0]] if close else [])
    draw.line(seq, fill=color, width=int(round(width)), joint="curve")
    # Pillow does not round the free ends of a polyline; do it by hand so the
    # checkmark tips are not chopped square.
    r = width / 2.0
    for p in (seq[0], seq[-1]):
        draw.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=color)


def _rounded_rect(draw, box, radius, color):
    draw.rounded_rectangle(box, radius=radius, fill=color)


# --------------------------------------------------------------------------
# Candidate renderers. Each takes the supersampled canvas size and the *target*
# size (so per-size decisions can be made) and returns an RGBA image.
# --------------------------------------------------------------------------

# Optical sizing: small icons get proportionally less padding, otherwise the
# mark loses too many real pixels.
HEIGHT_FRAC = {16: 0.88, 32: 0.86, 48: 0.84, 128: 0.78}


def render_solid(ss, size):
    img = Image.new("RGBA", (ss, ss), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    f, scale = _mapper(ss, HEIGHT_FRAC[size])
    d.polygon([f(p) for p in SHIELD], fill=ACCENT)
    if size >= 32:
        d.polygon([f(p) for p in CHECK_FILLED], fill=WHITE)
    else:
        # 16px: the filled check's arms would be ~1.4px. Draw a chunkier
        # stroked check instead — a simplified silhouette, not a downscale.
        _stroke(d, [f(p) for p in CHECK_STROKE], WHITE, 3.0 * scale)
    return img


# Stroke weights in viewBox units, tuned per target size so the *rendered*
# stroke lands near 1.7-2.2px at every size.
OUTLINE_W = {16: 2.4, 32: 2.0, 48: 1.9, 128: 1.8}


def render_outline(ss, size):
    img = Image.new("RGBA", (ss, ss), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # Slightly tighter so the outer stroke stays inside the padding box.
    f, scale = _mapper(ss, HEIGHT_FRAC[size] - 0.04)
    w = OUTLINE_W[size] * scale
    _stroke(d, [f(p) for p in SHIELD], ACCENT, w, close=True)
    if size >= 32:
        _stroke(d, [f(p) for p in CHECK_STROKE], ACCENT, w)
    else:
        # 16px: an outlined shield with a stroked check inside it clogs. Fill
        # the interior instead so the silhouette survives, and knock the check
        # out in white.
        d.polygon([f(p) for p in SHIELD], fill=ACCENT)
        _stroke(d, [f(p) for p in CHECK_STROKE], WHITE, 3.0 * scale)
    return img


TILE_FRAC = {16: 1.00, 32: 0.97, 48: 0.94, 128: 0.86}
TILE_RADIUS = {16: 0.16, 32: 0.19, 48: 0.21, 128: 0.22}


def render_badge(ss, size):
    img = Image.new("RGBA", (ss, ss), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    tf = TILE_FRAC[size]
    inset = (1.0 - tf) / 2.0 * ss
    box = [inset, inset, ss - inset - 1, ss - inset - 1]
    _rounded_rect(d, box, TILE_RADIUS[size] * tf * ss, ACCENT)

    # Shield sits inside the tile, so scale relative to the tile, not the canvas.
    shield_frac = {16: 0.86, 32: 0.78, 48: 0.70, 128: 0.66}[size]
    f, scale = _mapper(ss, shield_frac * tf)
    d.polygon([f(p) for p in SHIELD], fill=WHITE)

    # Note/context motif: horizontal rules knocked back out in accent blue.
    # Line count drops with size; at 16px it is a bare shield silhouette.
    lines = {128: 3, 48: 3, 32: 2, 16: 0}[size]
    if lines:
        rows = {3: (9.1, 12.0, 14.9), 2: (10.2, 13.6)}[lines]
        h = {3: 1.5, 2: 1.9}[lines]
        for i, y in enumerate(rows):
            short = i == lines - 1
            x0, x1 = 8.0, (13.4 if short else 16.0)
            _stroke(d, [f((x0, y)), f((x1, y))], ACCENT, h * scale)
    return img


RENDERERS = {
    "solid": render_solid,
    "outline": render_outline,
    "badge": render_badge,
}


def make_icon(variant, size):
    """Render one icon at exactly `size` x `size`, via a large supersample."""
    ss = 1024 if size >= 64 else 16 * size * 4  # 16->1024, 32->2048, 48->3072
    ss = min(ss, 2048)
    big = RENDERERS[variant](ss, size)
    return big.resize((size, size), Image.LANCZOS)


def write_variant(variant, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    paths = {}
    for size in SIZES:
        p = os.path.join(out_dir, f"icon{size}.png")
        make_icon(variant, size).save(p, "PNG", optimize=True)
        paths[size] = p
    return paths


# --------------------------------------------------------------------------
# Contact sheet
# --------------------------------------------------------------------------


def _font(px, bold=False):
    for path in (
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf" if bold else None,
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
    ):
        if path and os.path.exists(path):
            try:
                return ImageFont.truetype(path, px)
            except OSError:
                continue
    return ImageFont.load_default()


def _paste(sheet, icon, x, y):
    sheet.alpha_composite(icon, (int(x), int(y)))


NOTES = {
    "solid": "Solid #0a66c2 shield, white check. 16px uses a thicker 2-segment check, not a downscale.",
    "outline": "Line-art shield + check. Falls back to a filled shield at 16px, where the stroke clogs.",
    "badge": "Rounded blue tile, white shield, note rules. Carries its own background - toolbar-theme proof.",
}


def contact_sheet(candidates, path):
    """candidates: list of (variant, {size: PIL.Image})"""
    W, pad = 1000, 28
    inner = W - pad * 2
    col_w = (inner - 32) // 4

    f_title = _font(27, bold=True)
    f_head = _font(20, bold=True)
    f_lbl = _font(13)
    f_sub = _font(12)

    strip_h = 190
    mag_h = 156
    block_h = 32 + strip_h + 8 + strip_h + 10 + mag_h + 30
    H = 104 + block_h * len(candidates) + pad

    sheet = Image.new("RGBA", (W, H), (246, 247, 249, 255))
    d = ImageDraw.Draw(sheet)
    d.text((pad, 22), "Authenticity Notes for LinkedIn - icon candidates", font=f_title, fill=(29, 34, 38, 255))
    d.text(
        (pad, 58),
        "Top two strips are 1:1 pixels on the card's own light/dark backgrounds. "
        "Bottom row is nearest-neighbour magnification (real pixels) plus a 1:1 Chrome toolbar simulation.",
        font=f_sub,
        fill=(91, 107, 123, 255),
    )

    y = 104
    for variant, icons in candidates:
        d.text((pad, y), variant.upper(), font=f_head, fill=(10, 102, 194, 255))
        d.text((pad + 110, y + 5), NOTES[variant], font=f_sub, fill=(91, 107, 123, 255))
        y += 32

        for bg, name, fg in (
            (CARD_BG_LIGHT, "light  #ffffff", (91, 107, 123, 255)),
            (CARD_BG_DARK, "dark  #1b2027", (154, 167, 178, 255)),
        ):
            d.rounded_rectangle([pad, y, W - pad, y + strip_h], radius=10, fill=bg)
            d.text((pad + 14, y + 9), name, font=f_lbl, fill=fg)
            cx = pad + 16
            for size in SIZES:
                _paste(sheet, icons[size], cx + (col_w - size) / 2, y + 34 + (128 - size) / 2)
                d.text((cx + col_w / 2 - 20, y + strip_h - 24), f"{size}x{size}", font=f_lbl, fill=fg)
                cx += col_w
            y += strip_h + 8
        y += 2

        # Magnified real-pixel views + simulated toolbars.
        x = pad
        cell_w = 128 + 22
        for size, z in ((16, 8), (32, 4)):
            for bg, fg in ((CARD_BG_LIGHT, (91, 107, 123, 255)), (CARD_BG_DARK, (154, 167, 178, 255))):
                d.rounded_rectangle([x, y, x + cell_w, y + mag_h], radius=8, fill=bg)
                _paste(sheet, icons[size].resize((128, 128), Image.NEAREST), x + 11, y + 8)
                d.text((x + 11, y + mag_h - 22), f"{size}px @ {z}x", font=f_lbl, fill=fg)
                x += cell_w + 7
        for i, (bg, fg) in enumerate(
            ((TOOLBAR_LIGHT, (60, 64, 67, 255)), (TOOLBAR_DARK, (200, 205, 210, 255)))
        ):
            th = (mag_h - 8) // 2
            ty = y + i * (th + 8)
            d.rounded_rectangle([x, ty, W - pad, ty + th], radius=8, fill=bg)
            for k in range(3):
                _paste(sheet, icons[16], x + 18 + k * 28, ty + th / 2 - 8)
            d.text((x + 18 + 3 * 28 + 10, ty + th / 2 - 7), "16px @ 1:1", font=f_lbl, fill=fg)
        y += mag_h + 30

    sheet.convert("RGB").save(path, "PNG")
    return path


# --------------------------------------------------------------------------


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    repo = os.path.dirname(here)

    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out-dir", help="write every candidate under this directory")
    ap.add_argument("--contact-sheet", help="write the preview PNG here")
    ap.add_argument(
        "--install",
        choices=sorted(RENDERERS),
        help="also write this candidate into src/assets/icons/",
    )
    args = ap.parse_args()

    rendered = [(v, {s: make_icon(v, s) for s in SIZES}) for v in ("solid", "outline", "badge")]

    if args.out_dir:
        for variant, _ in rendered:
            paths = write_variant(variant, os.path.join(args.out_dir, variant))
            print(f"[make-icons] {variant}: {len(paths)} files -> {os.path.join(args.out_dir, variant)}")

    if args.contact_sheet:
        os.makedirs(os.path.dirname(os.path.abspath(args.contact_sheet)), exist_ok=True)
        contact_sheet(rendered, args.contact_sheet)
        print(f"[make-icons] contact sheet -> {args.contact_sheet}")

    if args.install:
        dest = os.path.join(repo, "src", "assets", "icons")
        os.makedirs(dest, exist_ok=True)
        if args.out_dir:
            src = os.path.join(args.out_dir, args.install)
            for size in SIZES:
                shutil.copyfile(
                    os.path.join(src, f"icon{size}.png"), os.path.join(dest, f"icon{size}.png")
                )
        else:
            write_variant(args.install, dest)
        print(f"[make-icons] installed '{args.install}' -> {dest}")

    if not (args.out_dir or args.contact_sheet or args.install):
        ap.print_help()


if __name__ == "__main__":
    main()
