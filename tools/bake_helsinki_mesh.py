#!/usr/bin/env python3
"""Bake a same-origin slice of the Helsinki 2017 reality mesh.

The city publishes the mesh as multi-gigabyte zips with no CORS header, so
the game cannot fetch it from the browser. This pulls subtiles around
Tuorinniemi out of the sheets that actually have a zip directory and writes
water-clipped binaries plus their textures under data/helsinki/.

The neighbourhood stays at L18 (about 7.5 cm imagery). Farther tiles are
L17, so a ride and the wide camera still have a mesh instead of a hard edge,
without bundling every sheet in the city at full resolution.

Coordinates in the OBJ are metres relative to EPSG:3879 origin
    (25490000 E, 6668000 N). Height is N2000 metres. Faces that sit entirely
under the water plane are dropped, and straddling faces are cut so the
photogrammetry sea does not cover the flat water photo.
"""

import json
import math
import os
import struct
import sys
import urllib.request
import zlib
from concurrent.futures import ThreadPoolExecutor, as_completed

ZIP_BASE = (
    'https://3d.hel.ninja/data/mesh/'
    'Helsinki3D-MESH_2017_OBJ_2km-250m_ZIP/Helsinki3D_2017_OBJ_'
)
# Sheets whose published zip has a real central directory. 674500 (the west
# shore) and 676502 (due north) are truncated on the city server and are
# not listed here.
ZIP_IDS = [
    '674502', '672502', '672500', '674504', '672504',
    '674498', '672498', '676498', '670502', '670500',
    '670504', '678502', '678500', '670498',
]
OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data', 'helsinki')

# Tuorinniemi, in the same local metres as the OBJ files.
ORIGIN_LOCAL = (12241.43, 6705.68)
# L18 inside this radius, L17 from here out to FAR_M.
NEAR_M = 2200
FAR_M = 3800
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


def fetch_range(url, start, length):
    if url.startswith('file:'):
        with open(url[5:], 'rb') as f:
            f.seek(start)
            data = f.read(length)
    else:
        req = urllib.request.Request(url, headers={'Range': f'bytes={start}-{start + length - 1}'})
        with urllib.request.urlopen(req, timeout=90) as res:
            data = res.read()
    if len(data) != length:
        raise RuntimeError(f'short read {len(data)} != {length} at {start}')
    return data


def read_local_zip(path):
    """Walk a truncated zip that has local headers but no central directory."""
    data = open(path, 'rb').read()
    url = 'file:' + path
    entries = {}
    off = 0
    end = len(data)
    while off + 30 < end:
        if data[off:off + 4] != b'PK\x03\x04':
            nxt = data.find(b'PK\x03\x04', off + 1, min(end, off + 64))
            if nxt < 0:
                break
            off = nxt
            continue
        flag, method = struct.unpack_from('<HH', data, off + 6)
        csize, usize = struct.unpack_from('<II', data, off + 18)
        nlen, elen = struct.unpack_from('<HH', data, off + 26)
        name = data[off + 30:off + 30 + nlen].decode('utf-8', 'replace').split('/')[-1]
        if flag & 8 and csize == 0:
            break
        entries[name] = (url, off, csize, usize, method)
        off += 30 + nlen + elen + csize
    return entries


def read_cd(url):
    """Central directory of one city zip. The files are about 2 GB, so only this table is fetched."""
    req = urllib.request.Request(url, method='HEAD')
    with urllib.request.urlopen(req, timeout=60) as res:
        size = int(res.headers['Content-Length'])
    tail_n = min(size, 22 + 65535)
    tail = fetch_range(url, size - tail_n, tail_n)
    sig = tail.rfind(b'PK\x05\x06')
    if sig < 0:
        raise RuntimeError('zip directory not found')
    cdsize, cdoff = struct.unpack_from('<II', tail, sig + 12)
    if cdsize == 0xFFFFFFFF or cdoff == 0xFFFFFFFF:
        raise RuntimeError('zip64 directory is not supported')
    cd = fetch_range(url, cdoff, cdsize)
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
        entries[name.split('/')[-1]] = (url, off, csize, usize, method)
        i += 46 + nlen + elen + clen
    return entries


def inflate_entry(entries, filename):
    url, off, csize, usize, method = entries[filename]
    head = fetch_range(url, off, 30)
    if head[:4] != b'PK\x03\x04':
        raise RuntimeError('bad local header ' + filename)
    nlen, elen = struct.unpack_from('<HH', head, 26)
    comp = fetch_range(url, off + 30 + nlen + elen, csize)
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


def pack_hki1(xyz, uv, indices):
    vc = len(xyz) // 3
    ic = len(indices)
    out = bytearray()
    out += b'HKI1'
    out += struct.pack('<II', vc, ic)
    out += struct.pack(f'<{len(xyz)}f', *xyz)
    out += struct.pack(f'<{len(uv)}f', *uv)
    out += struct.pack(f'<{ic}I', *indices)
    return bytes(out)


def pack_bin(xyz, uv, indices):
    """HKI2 stores centimetres and 16-bit UVs. A part that does not fit stays HKI1."""
    if sys.byteorder != 'little':
        return pack_hki1(xyz, uv, indices)
    vc = len(xyz) // 3
    ic = len(indices)
    if vc >= 65535 or vc < 3:
        return pack_hki1(xyz, uv, indices)
    xs = xyz[0::3]
    ys = xyz[1::3]
    zs = xyz[2::3]
    ox, oy, oz = min(xs), min(ys), min(zs)
    if max(max(xs) - ox, max(ys) - oy, max(zs) - oz) > 320:
        return pack_hki1(xyz, uv, indices)
    packed = array_h()
    for i in range(vc):
        for value, origin in ((xyz[i * 3], ox), (xyz[i * 3 + 1], oy), (xyz[i * 3 + 2], oz)):
            q = int(round((value - origin) * 100))
            if q < -32768 or q > 32767:
                return pack_hki1(xyz, uv, indices)
            packed.append(q)
    uvs = array_H()
    for value in uv:
        uvs.append(int(round(min(1.0, max(0.0, value)) * 65535)))
    idxs = array_H()
    for value in indices:
        idxs.append(value)
    out = bytearray()
    out += b'HKI2'
    out += struct.pack('<III', vc, ic, 0)
    out += struct.pack('<fff', ox, oy, oz)
    out += packed.tobytes()
    out += uvs.tobytes()
    out += idxs.tobytes()
    return bytes(out)


def array_h():
    import array
    return array.array('h')


def array_H():
    import array
    return array.array('H')


def iter_positions(data):
    magic = data[:4]
    vc, ic = struct.unpack_from('<II', data, 4)
    if magic == b'HKI1':
        xyz = struct.unpack_from(f'<{vc * 3}f', data, 12)
        for i in range(vc):
            yield xyz[i * 3], xyz[i * 3 + 1], xyz[i * 3 + 2]
        return
    if magic != b'HKI2':
        return
    ox, oy, oz = struct.unpack_from('<fff', data, 16)
    off = 28
    for _ in range(vc):
        x, y, z = struct.unpack_from('<hhh', data, off)
        off += 6
        yield ox + x / 100.0, oy + y / 100.0, oz + z / 100.0


def tile_center(col, row):
    # Tile_+055_+027 is x 12000–12250, y 6500–6750.
    return 12000 + (col - 55) * 250 + 125, (row - 1) * 250 + 125


def tile_lod(dist):
    if dist <= NEAR_M:
        return 'L18'
    if dist <= FAR_M:
        return 'L17'
    return None


def selected_objs(entries):
    """One OBJ per subtile. L18 near the beach, L17 farther out."""
    names = []
    for name in entries:
        if not (name.startswith('Tile_+') and name.endswith('.obj')):
            continue
        if '_L18_' not in name and '_L17_' not in name:
            continue
        col = int(name[6:9])
        row = int(name[11:14])
        x, y = tile_center(col, row)
        lod = tile_lod(math.hypot(x - ORIGIN_LOCAL[0], y - ORIGIN_LOCAL[1]))
        if lod is None or f'_{lod}_' not in name:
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
    entries = {}
    for zip_id in ZIP_IDS:
        url = ZIP_BASE + zip_id + 'x2.zip'
        try:
            found = read_cd(url)
        except Exception as err:
            print(f'skip {zip_id}: {err}', flush=True)
            continue
        entries.update(found)
        print(f'{zip_id} entries {len(found)}', flush=True)
    # The due-north sheet is published as a zero-padded zip with no directory.
    # A local copy of the bytes that are actually there fills that strip.
    north = '/tmp/hki/north.zip'
    if os.path.exists(north):
        found = read_local_zip(north)
        entries.update(found)
        print(f'north local entries {len(found)}', flush=True)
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
    skipped = {}
    for item in results:
        kind = item[0]
        if kind != 'ok' and kind != 'cached':
            skipped[kind] = skipped.get(kind, 0) + 1
    parts = []
    min_lat = min_lng = 1e9
    max_lat = max_lng = -1e9
    # Every baked patch inside the ride radius, including ones written by an
    # earlier run. The manifest is what the game streams.
    for name in sorted(os.listdir(OUT_DIR)):
        if not name.endswith('.bin'):
            continue
        base = name[:-4]
        if len(base) < 10 or base[0] != 'c' or base[4:6] != '_r':
            continue
        col = int(base[1:4])
        row = int(base[6:9])
        cx, cy = tile_center(col, row)
        if math.hypot(cx - ORIGIN_LOCAL[0], cy - ORIGIN_LOCAL[1]) > FAR_M + 5:
            continue
        if not os.path.exists(os.path.join(OUT_DIR, base + '.jpg')):
            continue
        bin_path = os.path.join(OUT_DIR, base + '.bin')
        data = open(bin_path, 'rb').read()
        vc, ic = struct.unpack_from('<II', data, 4)
        for x, y, z in iter_positions(data):
            lat, lng = gk_inv(ORIGIN_E + x, ORIGIN_N + y)
            min_lat = min(min_lat, lat)
            max_lat = max(max_lat, lat)
            min_lng = min(min_lng, lng)
            max_lng = max(max_lng, lng)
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
