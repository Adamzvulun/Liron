"""The app's own pictures as flat shapes: every patch between two ink lines, with its color.
Used by draw.py. Needs opencv-python-headless, scikit-image, fonttools, brotli and Pillow (a venv outside the repo)."""
import warnings
import cv2
import numpy as np
from skimage.morphology import remove_small_objects

warnings.filterwarnings('ignore')


def ink(img, dark, ridge, k):
    """The painting's ink lines: darker than `dark`, and by `ridge` than what is beside them."""
    lum = img.astype(float).mean(2)
    near = cv2.morphologyEx(lum.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((k, k), np.uint8))
    line = remove_small_objects((lum < dark) & (near - lum > ridge), 40)
    return cv2.dilate(line.astype(np.uint8), np.ones((2, 2), np.uint8)) > 0


def cells(img, line, smallest, split=(2500, 16)):
    """[{area, color, points, box}], the largest first. A patch of several colors is cut into them."""
    out = []

    def take(mask, x, y):
        n, lab, st, _ = cv2.connectedComponentsWithStats(mask, connectivity=4)
        for i in range(1, n):
            a = st[i][4]
            if a < smallest:
                continue
            bx, by, w, h = st[i][:4]
            m = (lab[by : by + h, bx : bx + w] == i).astype(np.uint8)
            px = img[y + by : y + by + h, x + bx : x + bx + w][m > 0]
            yield a, m, px, x + bx, y + by, w, h

    def add(a, m, px, x, y, w, h):
        m = cv2.copyMakeBorder(m, 2, 2, 2, 2, cv2.BORDER_CONSTANT)
        c = max(
            cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], key=cv2.contourArea
        )
        out.append(
            dict(
                area=int(a),
                color=np.median(px, axis=0),
                points=c.reshape(-1, 2) + [x - 2, y - 2],
                box=(x, y, w, h),
            )
        )

    for a, m, px, x, y, w, h in take((~line).astype(np.uint8), 0, 0):
        if a < split[0] or px.astype(float).std(0).max() < split[1]:
            add(a, m, px, x, y, w, h)
            continue
        lab = cv2.cvtColor(px.reshape(-1, 1, 3), cv2.COLOR_RGB2LAB).reshape(-1, 3).astype(np.float32)
        cv2.setRNGSeed(7)
        k = 5 if a > 40000 else 3
        _, l, _ = cv2.kmeans(lab, k, None, (3, 30, 0.5), 3, cv2.KMEANS_PP_CENTERS)
        full = np.zeros(m.shape, np.uint8)
        full[m > 0] = l.ravel() + 1
        full = cv2.medianBlur(full, 7)
        # The whole patch first, in its largest color, so no gap shows between the parts.
        big = np.bincount(l.ravel()).argmax()
        add(a, m, px[l.ravel() == big], x, y, w, h)
        for j in range(k):
            if j == big:
                continue
            for part in take((full == j + 1).astype(np.uint8), x, y):
                if part[0] > max(smallest * 4, 700):
                    add(*part)
    return sorted(out, key=lambda c: -c['area'])


def palette(found, n):
    """At most `n` colors for all of them, as #rgb or #rrggbb."""
    px = np.float32([c['color'] for c in found])
    weight = np.sqrt([c['area'] for c in found])
    many = np.repeat(px, np.maximum(1, (weight / 12).astype(int)), 0)
    cv2.setRNGSeed(7)
    _, _, mid = cv2.kmeans(many, min(n, len(px)), None, (3, 60, 0.3), 5, cv2.KMEANS_PP_CENTERS)
    for c in found:
        r, g, b = mid[np.linalg.norm(mid - c['color'], axis=1).argmin()].round().astype(int)
        c['fill'] = f'#{r:02x}{g:02x}{b:02x}'


def simple(points, eps):
    return cv2.approxPolyDP(points.astype(np.float32).reshape(-1, 1, 2), eps, True).reshape(-1, 2)


def path(polygons, q, origin=(0, 0)):
    """Closed shapes as one path, in whole steps of `q` px from `origin`."""
    s, cx, cy = '', 0, 0

    def num(v):
        return str(v) if v < 0 or s[-1:] in 'mz' else f' {v}'

    for poly in polygons:
        p = np.round((poly - np.float32(origin)) / q).astype(int)
        p = [t for i, t in enumerate(p) if i == 0 or (t != p[i - 1]).any()]
        if len(p) < 3:
            continue
        s += 'm'
        s += num(p[0][0] - cx)
        s += num(p[0][1] - cy)
        for i in range(1, len(p)):
            s += num(p[i][0] - p[i - 1][0])
            s += num(p[i][1] - p[i - 1][1])
        s += 'z'
        cx, cy = p[0]
    return s
