#!/usr/bin/env python3
"""Bake a same-origin slice of the Helsinki 2017 reality mesh.

The city publishes the mesh as multi-gigabyte zips with no CORS header, so
the game cannot fetch it from the browser. This pulls the L18 subtiles
around the Tuorinniemi shore out of Helsinki3D_2017_OBJ_674502x2.zip and
writes water-clipped binaries plus their textures under data/helsinki/.

Coordinates in the OBJ are metres relative to EPSG:3879 origin
(25490000 E, 6668000 N). Height is N2000 metres. Faces that sit entirely
under the water plane are dropped, and straddling faces are cut so the
photogrammetry sea does not cover the flat water photo.
"""

import json
import math
import os
import struct
import urllib.request
import zlib
from concurrent.futures import ThreadPoolExecutor, as_completed

ZIP_URL = (
    'https://3d.hel.ninja/data/mesh/'
    'Helsinki3D-MESH_2017_OBJ_2km-250m_ZIP/Helsinki3D_2017_OBJ_674502x2.zip'
)
OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data', 'helsinki')

# Tuorinniemi, in the same local metres as the OBJ files. Tiles whose
# centre is inside this radius of the beach are the rideable shore.
ORIGIN_LOCAL = (12241.43, 6705.68)
MAX_DIST_M = 1100
LOD = 'L18'
WATER_Z = 0.5
ORIGIN_E = 25490000.0
ORIGIN_N = 6668000.0

A = 6378137.0
F = 1 / 298.257222101
E2 = F * (2 - F)
EP2 = E2 / (1 - E2)
E4 = E2 * E2
E6 = E4 * E2
LON0 = math.radians(25.0)
FALSE_E = 25500000.0


def gk_inv(east, north):
    """Inverse transverse Mercator for ETRS-GK25 (EPSG:3879)."""
    x = east - FALSE_E
    y = north
    mu = y / (A * (1 - E2 / 4 - 3 * E4 / 64 - 5 * E6 / 256))
    e1 = (1 - math.sqrt(1 - E2)) / (1 + math.sqrt(1 - E2))
    phi1 = (
        mu
        + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * math.sin(2 * mu)
        + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * math.sin(4 * mu)
        + (151 * e1 ** 3 / 96) * math.sin(6 * mu)
        + (1097 * e1 ** 4 / 512) * math.sin(8 * mu)
    )
    c1 = EP2 * math.cos(phi1) ** 2
    t1 = math.tan(phi1) ** 2
    n1 = A / math.sqrt(1 - E2 * math.sin(phi1) ** 2)
    r1 = A * (1 - E2) / (1 - E2 * math.sin(phi1) ** 2) ** 1.5
    d = x / n1
    phi = phi1 - (n1 * math.tan(phi1) / r1) * (
        d * d / 2
        - (5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * EP2) * d ** 4 / 24
        + (61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * EP2 - 3 * c1 * c1) * d ** 6 / 720
    )
    lam = LON0 + (
        d
        - (1 + 2 * t1 + c1) * d ** 3 / 6
        + (5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * EP2 + 24 * t1 * t1) * d ** 5 / 120
    ) / math.cos(phi1)
    return math.degrees(phi), math.degrees(lam)


def read_cd():
    """Central directory of the city zip. The file is about 2 GB, so only this table is fetched."""
    req = urllib.request.Request(ZIP_URL, method='HEAD')
    with urllib.request.urlopen(req, timeout=60) as res:
        size = int(res.headers['Content-Length'])
    tail_n = min(size, 22 + 65535)
    tail = fetch_range(size - tail_n, tail_n)
    sig = tail.rfind(b'PK\x05\x06')
    if sig < 0:
        raise RuntimeError('zip directory not found')
    cdsize, cdoff = struct.unpack_from('<II', tail, sig + 12)
    if cdsize == 0xFFFFFFFF or cdoff == 0xFFFFFFFF:
        raise RuntimeError('zip64 directory is not supported')
    cd = fetch_range(cdoff, cdsize)
    entries = {}
    i = 0
    while i + 46 <= len(cd):
        if cd[i:i + 4] != b'PK\x01\x02':
            i += 1
            continue
        _, _, _, method, _, _, _, csize, usize, nlen, elen, clen, _, _, _, off = struct.unpack_from(
            '<HHHHHHIIIHHHHHII', cd, i + 4
        )
        name = cd[i + 46:i + 46 + nlen].decode('utf-8', 'replace')
        entries[name.split('/')[-1]] = (off, csize, usize, method)
        i += 46 + nlen + elen + clen
    return entries


def fetch_range(start, length):
    req = urllib.request.Request(ZIP_URL, headers={'Range': f'bytes={start}-{start + length - 1}'})
    with urllib.request.urlopen(req, timeout=90) as res:
        data = res.read()
    if len(data) != length:
        raise RuntimeError(f'short read {len(data)} != {length} at {start}')
    return data


def inflate_entry(entries, filename):
    off, csize, usize, method = entries[filename]
    head = fetch_range(off, 30)
    if head[:4] != b'PK\x03\x04':
        raise RuntimeError('bad local header ' + filename)
    nlen, elen = struct.unpack_from('<HH', head, 26)
    comp = fetch_range(off + 30 + nlen + elen, csize)
    if method == 0:
        raw = comp
    elif method == 8:
        raw = zlib.decompress(comp, -15)
    else:
        raise RuntimeError(f'unsupported method {method} for {filename}')
    if usize and len(raw) != usize:
        raise RuntimeError(f'size mismatch {filename}: {len(raw)} != {usize}')
    return raw


def parse_obj(text):
    verts = []
    uvs = []
    faces = []  # (vi, ti) triplets, 0-based
    for line in text.splitlines():
        if line.startswith('v '):
            parts = line.split()
            verts.append((float(parts[1]), float(parts[2]), float(parts[3])))
        elif line.startswith('vt '):
            parts = line.split()
            uvs.append((float(parts[1]), float(parts[2])))
        elif line.startswith('f '):
            corners = []
            for tok in line.split()[1:]:
                bits = tok.split('/')
                vi = int(bits[0])
                ti = int(bits[1]) if len(bits) > 1 and bits[1] else 0
                if vi < 0:
                    vi = len(verts) + vi
                else:
                    vi -= 1
                if ti < 0:
                    ti = len(uvs) + ti
                elif ti:
                    ti -= 1
                corners.append((vi, ti))
            for k in range(1, len(corners) - 1):
                faces.append((corners[0], corners[k], corners[k + 1]))
    return verts, uvs, faces


def lerp(a, b, z):
    dz = b[2] - a[2]
    t = 0 if dz == 0 else (z - a[2]) / dz
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(5))


def clip_above(poly, z):
    if not poly:
        return []
    out = []
    s = poly[-1]
    for e in poly:
        if e[2] >= z:
            if s[2] < z:
                out.append(lerp(s, e, z))
            out.append(e)
        elif s[2] >= z:
            out.append(lerp(s, e, z))
        s = e
    return out


def build_mesh(verts, uvs, faces):
    """Return (xyz, uv, indices) with the sea cut away, or None."""
    key_to_i = {}
    xyz = []
    uv = []
    indices = []

    def vid(p):
        key = (round(p[0], 3), round(p[1], 3), round(p[2], 3), round(p[3], 5), round(p[4], 5))
        i = key_to_i.get(key)
        if i is None:
            i = len(xyz) // 3
            key_to_i[key] = i
            xyz.extend((p[0], p[1], p[2]))
            uv.extend((p[3], p[4]))
        return i

    kept = 0
    for (a, b, c) in faces:
        poly = []
        ok = True
        for vi, ti in (a, b, c):
            if vi < 0 or vi >= len(verts) or ti < 0 or ti >= len(uvs):
                ok = False
                break
            x, y, z = verts[vi]
            u, v = uvs[ti]
            poly.append((x, y, z, u, v))
        if not ok:
            continue
        clipped = clip_above(poly, WATER_Z)
        if len(clipped) < 3:
            continue
        ids = [vid(p) for p in clipped]
        for k in range(1, len(ids) - 1):
            i0, i1, i2 = ids[0], ids[k], ids[k + 1]
            if i0 == i1 or i1 == i2 or i2 == i0:
                continue
            indices.extend((i0, i1, i2))
            kept += 1
    if kept < 12 or len(xyz) < 9:
        return None
    return xyz, uv, indices


def pack_bin(xyz, uv, indices):
    vc = len(xyz) // 3
    ic = len(indices)
    out = bytearray()
    out += b'HKI1'
    out += struct.pack('<II', vc, ic)
    out += struct.pack(f'<{len(xyz)}f', *xyz)
    out += struct.pack(f'<{len(uv)}f', *uv)
    out += struct.pack(f'<{ic}I', *indices)
    return bytes(out)


def tile_center(col, row):
    # Tile_+055_+027 is x 12000–12250, y 6500–6750.
    return 12000 + (col - 55) * 250 + 125, (row - 1) * 250 + 125


def selected_objs(entries):
    names = []
    for name in entries:
        if not (name.startswith('Tile_+') and f'_{LOD}_' in name and name.endswith('.obj')):
            continue
        col = int(name[6:9])
        row = int(name[11:14])
        x, y = tile_center(col, row)
        if math.hypot(x - ORIGIN_LOCAL[0], y - ORIGIN_LOCAL[1]) > MAX_DIST_M:
            continue
        names.append(name)
    names.sort()
    return names


def bake_one(entries, obj_name):
    stem = obj_name[:-4]  # Tile_+055_+027_L18_00000
    col = int(stem[6:9])
    row = int(stem[11:14])
    sub = stem.split('_')[-1]
    base = f'c{col:03d}_r{row:03d}_s{sub}'
    bin_path = os.path.join(OUT_DIR, base + '.bin')
    jpg_name = stem + '_0.jpg'
    jpg_path = os.path.join(OUT_DIR, base + '.jpg')
    if os.path.exists(bin_path) and os.path.exists(jpg_path):
        return ('cached', base)
    if jpg_name not in entries:
        return ('nojpg', base)
    raw = inflate_entry(entries, obj_name)
    built = build_mesh(*parse_obj(raw.decode('utf-8', 'replace')))
    if not built:
        return ('water', base)
    xyz, uv, indices = built
    jpg = inflate_entry(entries, jpg_name)
    if jpg[:2] != b'\xff\xd8':
        return ('badjpg', base)
    with open(bin_path, 'wb') as f:
        f.write(pack_bin(xyz, uv, indices))
    with open(jpg_path, 'wb') as f:
        f.write(jpg)
    return ('ok', base, len(xyz) // 3, len(indices) // 3, len(jpg))


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    # Sanity: the published Tuorinniemi point must invert back onto itself.
    lat, lng = gk_inv(25502241.43, 6674705.68)
    if abs(lat - 60.185185) > 1e-5 or abs(lng - 25.040395) > 1e-5:
        raise SystemExit(f'GK inverse drifted: {lat}, {lng}')
    entries = read_cd()
    names = selected_objs(entries)
    print(f'{len(names)} obj candidates', flush=True)
    results = []
    with ThreadPoolExecutor(max_workers=8) as pool:
        futs = [pool.submit(bake_one, entries, name) for name in names]
        done = 0
        for fut in as_completed(futs):
            results.append(fut.result())
            done += 1
            if done % 24 == 0 or done == len(names):
                print(f'  {done}/{len(names)}', flush=True)
    parts = []
    min_lat = min_lng = 1e9
    max_lat = max_lng = -1e9
    skipped = {}
    for item in results:
        kind = item[0]
        if kind != 'ok' and kind != 'cached':
            skipped[kind] = skipped.get(kind, 0) + 1
            continue
        base = item[1]
        bin_path = os.path.join(OUT_DIR, base + '.bin')
        data = open(bin_path, 'rb').read()
        vc, ic = struct.unpack_from('<II', data, 4)
        xyz = struct.unpack_from(f'<{vc * 3}f', data, 12)
        for i in range(vc):
            lat, lng = gk_inv(ORIGIN_E + xyz[i * 3], ORIGIN_N + xyz[i * 3 + 1])
            min_lat = min(min_lat, lat)
            max_lat = max(max_lat, lat)
            min_lng = min(min_lng, lng)
            max_lng = max(max_lng, lng)
        col = int(base[1:4])
        row = int(base[6:9])
        cx, cy = tile_center(col, row)
        lat, lng = gk_inv(ORIGIN_E + cx, ORIGIN_N + cy)
        parts.append({
            'file': base + '.bin',
            'tex': base + '.jpg',
            'lat': lat,
            'lng': lng,
            'verts': vc,
            'tris': ic // 3
        })
    parts.sort(key=lambda p: p['file'])
    manifest = {
        'attribution': 'Helsinki 3D mesh © City of Helsinki, CC BY 4.0 (2017)',
        'source': 'https://kartta.hel.fi/3d/',
        'srs': 'EPSG:3879',
        'origin': [ORIGIN_E, ORIGIN_N],
        'waterZ': WATER_Z,
        'bounds': {
            'minLat': min_lat,
            'maxLat': max_lat,
            'minLng': min_lng,
            'maxLng': max_lng
        },
        'parts': parts
    }
    with open(os.path.join(OUT_DIR, 'manifest.json'), 'w') as f:
        json.dump(manifest, f, indent=2)
        f.write('\n')
    total = sum(os.path.getsize(os.path.join(OUT_DIR, p['file'])) + os.path.getsize(os.path.join(OUT_DIR, p['tex'])) for p in parts)
    print(f'parts {len(parts)}  bytes {total}  skipped {skipped}')
    print('bounds', manifest['bounds'])


if __name__ == '__main__':
    main()
