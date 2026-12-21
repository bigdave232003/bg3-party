"""Turn a game screenshot into a pen-and-watercolour sketch on torn parchment (the journal's "From the party" style).

    python sketch.py <in.jpg> <out.jpg> [--crop-bottom 0.17] [--seed N] [--focus x,y]

--crop-bottom drops that fraction of the frame's height (subtitles, buttons) before drawing.
--focus is where the colour concentrates (0..1 of width/height); the rest stays mostly pen and ink.
Needs Pillow and numpy.
"""
import argparse
import numpy as np
from PIL import Image, ImageFilter, ImageOps

W, H = 1600, 893


def blur(a, r):
    im = Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8))
    return np.asarray(im.filter(ImageFilter.GaussianBlur(r)), dtype=np.float32) / 255


def noise(rng, scale, shape=(H, W)):
    small = rng.random((max(2, shape[0] // scale), max(2, shape[1] // scale))).astype(np.float32)
    im = Image.fromarray((small * 255).astype(np.uint8)).resize((shape[1], shape[0]), Image.BICUBIC)
    return np.asarray(im, dtype=np.float32) / 255


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src'); ap.add_argument('dst')
    ap.add_argument('--crop-bottom', type=float, default=0.0)
    ap.add_argument('--crop-top', type=float, default=0.0)
    ap.add_argument('--seed', type=int, default=7)
    ap.add_argument('--focus', default='0.5,0.45')
    a = ap.parse_args()
    rng = np.random.default_rng(a.seed)
    fx, fy = (float(v) for v in a.focus.split(','))

    src = Image.open(a.src).convert('RGB')
    w0, h0 = src.size
    top = int(h0 * a.crop_top); bottom = int(h0 * (1 - a.crop_bottom))
    ch = bottom - top; cw = min(w0, int(ch * W / H)); left = int(max(0, min(w0 - cw, fx * w0 - cw / 2)))
    src = src.crop((left, top, left + cw, bottom)).resize((W, H), Image.LANCZOS)
    rgb = np.asarray(src, dtype=np.float32) / 255
    # lift the shadows: game frames are dark, sketches are light
    g = np.asarray(ImageOps.autocontrast(src.convert('L').filter(ImageFilter.MedianFilter(5)), cutoff=1), dtype=np.float32) / 255
    g = np.power(g, 0.6 if g.mean() > 0.3 else 0.42)      # very dark frames get lifted more

    # --- ink: pencil-dodge for hatching tone plus difference-of-Gaussians for outlines
    inv = blur(1 - g, 10)
    dodge = np.clip(g / np.maximum(1 - inv, 1e-3), 0, 1)
    dodge = np.power(dodge, 2.2)
    d1, d2 = blur(g, 1.0), blur(g, 2.6)
    dog = d1 - 0.985 * d2
    edges = np.clip(1 + np.tanh(dog * 40) , 0, 1)        # 1 = paper, 0 = ink line
    edges = np.where(dog < 0, edges, 1.0)
    ink = np.minimum(dodge, 0.25 + 0.75 * edges)
    # hatching: diagonal strokes in the darker areas
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    hatch = (np.sin((xx + yy) * 0.9 + noise(rng, 40) * 6) > 0.55).astype(np.float32)
    dark = np.clip((0.45 - blur(g, 3)) / 0.45, 0, 1)
    ink = ink * (1 - 0.35 * hatch * dark)
    ink = np.clip(ink, 0, 1)
    # lines fade away from the subject, like a sketch that only roughs in the background
    yy2, xx2 = yy / H, xx / W
    far = np.clip(np.sqrt(((xx2 - fx) / 0.55) ** 2 + ((yy2 - fy) / 0.7) ** 2) - 0.35, 0, 1)
    ink = 1 - (1 - ink) * (1 - 0.9 * np.clip(far * 1.6, 0, 1))

    # --- watercolour wash: flattened, desaturated colour, strongest around the focus
    col = Image.fromarray((rgb * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(9)).filter(ImageFilter.MedianFilter(9))
    col = col.filter(ImageFilter.GaussianBlur(2.5))
    c = np.asarray(col, dtype=np.float32) / 255
    lum = c.mean(axis=2, keepdims=True)
    c = lum + (c - lum) * 1.8                              # watercolour is brighter than the game's grade
    c = np.clip(0.22 + c * 0.95, 0, 1)                     # lighten towards paper
    c = np.round(c * 16) / 16                              # flat-ish washes
    c = np.asarray(Image.fromarray((c * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3)), dtype=np.float32) / 255
    r = np.sqrt(((xx / W - fx) / 0.42) ** 2 + ((yy / H - fy) / 0.55) ** 2)
    focus = np.clip(1.25 - r, 0, 1)
    patch = np.clip(noise(rng, 90) * 1.4 - 0.15, 0, 1)
    alpha = np.clip(focus * (0.75 + 0.45 * patch), 0, 0.95)[..., None]
    # pigment pools at the wash edges
    edge_pool = np.abs(blur(alpha[..., 0], 2) - blur(alpha[..., 0], 8))[..., None] * 1.5

    # --- parchment
    base = np.array([0.93, 0.86, 0.72], dtype=np.float32)
    fib = (noise(rng, 2) - 0.5) * 0.05 + (noise(rng, 6) - 0.5) * 0.05
    blot = (noise(rng, 120) - 0.5) * 0.12 + (noise(rng, 30) - 0.5) * 0.05
    paper = base[None, None, :] * (1 + fib[..., None] + blot[..., None])
    for _ in range(rng.integers(2, 5)):                    # tea stains
        cx, cy, rad = rng.random() * W, rng.random() * H, 30 + rng.random() * 90
        d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / rad
        ring = np.exp(-((d - 1) * 6) ** 2) * 0.10 + np.clip(1 - d, 0, 1) * 0.04
        paper = paper * (1 - ring[..., None] * np.array([0.2, 0.45, 0.9]))
    ex = np.minimum(xx, W - 1 - xx) / W; ey = np.minimum(yy, H - 1 - yy) / H
    burn = np.clip(1 - np.minimum(ex * 9, ey * 6), 0, 1) ** 2
    paper = paper * (1 - burn[..., None] * np.array([0.25, 0.35, 0.5]))

    wash = paper * (1 - alpha + alpha * c) * (1 - edge_pool * 0.25)
    inkcol = np.array([0.18, 0.12, 0.08], dtype=np.float32)
    out = wash * ink[..., None] + inkcol * (1 - ink[..., None]) * 0.0
    out = out * (0.92 + 0.08 * ink[..., None])

    # --- torn edge on white
    m = np.ones((H, W), dtype=np.float32)
    jag_x = (noise(rng, 14, (H, 1))[:, 0] * 7 + noise(rng, 90, (H, 1))[:, 0] * 16 + 5)
    jag_y = (noise(rng, 14, (1, W))[0] * 7 + noise(rng, 90, (1, W))[0] * 16 + 5)
    m[(xx < jag_x[:, None]) | (W - 1 - xx < jag_x[::-1][:, None])] = 0
    m[(yy < jag_y[None, :]) | (H - 1 - yy < jag_y[::-1][None, :])] = 0
    m = blur(m, 0.8)[..., None]
    final = out * m + (1 - m) * 1.0
    Image.fromarray(np.clip(final * 255, 0, 255).astype(np.uint8)).save(a.dst, quality=88)


if __name__ == '__main__':
    main()
