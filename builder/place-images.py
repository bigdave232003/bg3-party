"""Put generated images into the site.

Portraits:  python place-images.py portrait <id> <generated.png> <label> <sub> [faceX faceY faceW]
  - writes portraits/<id>-NN.jpg (next free number, 640 wide)
  - adds a GALLERY entry {file,label,sub} for <id>
  - replaces the sheet's hero image (864x1152) and the nav chip (96x96 face crop;
    faceX/faceY = face centre and faceW = crop width, as fractions of the image)

Drawings:   python place-images.py drawing <generated.png> <out journal/....jpg>
  - centre-crops to 16:9-ish 1600x893 and saves as JPEG

Run from the repo root or builder/; paths are relative to the repo root.
"""
import base64, io, json, os, re, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(ROOT, 'index.html')


def fit(im, w, h):
    """Centre-crop to w:h then resize."""
    r = w / h
    W, H = im.size
    if W / H > r:
        nw = int(H * r); x = (W - nw) // 2; im = im.crop((x, 0, x + nw, H))
    else:
        nh = int(W / r); y = (H - nh) // 2; im = im.crop((0, y, W, y + nh))
    return im.resize((w, h), Image.LANCZOS)


def jpeg_b64(im, q):
    b = io.BytesIO(); im.save(b, 'JPEG', quality=q, optimize=True, progressive=True)
    return base64.b64encode(b.getvalue()).decode()


def portrait(cid, src, label, sub, fx=0.5, fy=0.2, fw=0.3):
    im = Image.open(src).convert('RGB')
    W, H = im.size
    if abs(W / H - 0.75) > 0.01:
        im = fit(im, 1752, 2336)
        W, H = im.size
    # next number
    nums = [int(m.group(1)) for f in os.listdir(os.path.join(ROOT, 'portraits'))
            for m in [re.match(r'%s-(\d+)\.jpg$' % cid, f)] if m]
    n = max(nums, default=0) + 1
    rel = f'portraits/{cid}-{n:02d}.jpg'
    small = im.resize((640, int(640 * H / W)), Image.LANCZOS)
    small.save(os.path.join(ROOT, rel), 'JPEG', quality=88, optimize=True, progressive=True)

    hero = jpeg_b64(im.resize((864, 1152), Image.LANCZOS), 84)
    s = int(fw * W); cx, cy = int(fx * W), int(fy * H)
    box = (max(0, cx - s // 2), max(0, cy - s // 2))
    box = box + (box[0] + s, box[1] + s)
    chip = jpeg_b64(im.crop(box).resize((96, 96), Image.LANCZOS), 85)

    t = open(INDEX, encoding='utf-8', newline='').read()
    # hero
    pat = re.compile(r'(<div class="sheet" id="sheet-%s" hidden>\s*<header class="hero">\s*<div class="wrap">\s*<figure class="portrait">\s*<img src=")data:image/[a-z]+;base64,[^"]+' % cid)
    t, k = pat.subn(lambda m: m.group(1) + 'data:image/jpeg;base64,' + hero, t)
    assert k == 1, f'hero for {cid} not found'
    # chip
    pat = re.compile(r'(<a class="who" href="#%s" data-sheet="%s"[^>]*><img src=")data:image/[a-z]+;base64,[^"]+' % (cid, cid))
    t, k = pat.subn(lambda m: m.group(1) + 'data:image/jpeg;base64,' + chip, t)
    assert k == 1, f'chip for {cid} not found'
    # gallery
    m = re.search(r'var GALLERY = (\{.*?\});', t, re.S)
    g = json.loads(m.group(1))
    g.setdefault(cid, [])
    g[cid] = [e for e in g[cid] if e['file'] != rel] + [{'file': rel, 'label': label, 'sub': sub}]
    t = t[:m.start(1)] + json.dumps(g, ensure_ascii=False, indent=4).replace('\n', '\r\n') + t[m.end(1):]
    open(INDEX, 'w', encoding='utf-8', newline='').write(t)
    print(f'{cid}: {rel}, hero + chip replaced, gallery now {len(g[cid])}')


def drawing(src, out):
    im = fit(Image.open(src).convert('RGB'), 1600, 893)
    im.save(os.path.join(ROOT, out), 'JPEG', quality=86, optimize=True, progressive=True)
    print('wrote', out)


if __name__ == '__main__':
    a = sys.argv[1:]
    if a[0] == 'portrait':
        portrait(a[1], a[2], a[3], a[4], *map(float, a[5:8]))
    elif a[0] == 'drawing':
        drawing(a[1], a[2])
    else:
        sys.exit(__doc__)
