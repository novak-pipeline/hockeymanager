"""One file out of the people's own files (people.py --only), small enough to ship: src/render3d/assets/people.bin.

  python people_pack.py <out> <one.bin> <two.bin> ...      python people_pack.py --cast people.py (their names)
  python people_pack.py --splice <one.bin> <some-poses.bin>      (poses made again put in the place of the old ones)

'PPL2', then a gzip of: header length, JSON, tables. Every table is written as the step from the number before it (the same axis of the
vertex before), the low bytes of all of them first and then the high ones: what is next to each other on a body is alike.
"""
import sys, json, struct, gzip, re
import numpy as np

if sys.argv[1] == '--cast':
    print(*re.findall(r"^    '(\w+)': dict\(h=", open(sys.argv[2], encoding='utf8').read(), re.M)); sys.exit()
if sys.argv[1] == '--splice':
    def split(f): raw = bytearray(open(f, 'rb').read()); n = struct.unpack_from('<I', raw, 4)[0]; return raw, json.loads(raw[8:8 + n]), 8 + n
    (a, ha, ba), (b, hb, bb) = split(sys.argv[2]), split(sys.argv[3]); p, q = ha['people'][0], hb['people'][0]; v = p['verts']
    assert p['name'] == q['name'] and v == q['verts'] and ha['scale'] == hb['scale'], 'not the same body'
    # (Blender's remesh puts the corners in another order on another number of threads: such a pose tears him to pieces)
    size = {'rest': v * 8, 'index': p['tris'] * 6}
    for key, n in size.items(): assert p['tris'] == q['tris'] and a[ba + p[key]:ba + p[key] + n] == b[bb + q[key]:bb + q[key] + n], f"{p['name']}: not the same corners; build him whole, on the same number of threads"
    for k, pose in enumerate(hb['poses']):
        i = ha['poses'].index(pose)
        for key, n in (('pos', v * 6), ('nrm', v * 4)): a[ba + p[key] + i * n:ba + p[key] + (i + 1) * n] = b[bb + q[key] + k * n:bb + q[key] + (k + 1) * n]
        for key in ('heads', 'head'):
            if key in p and isinstance(p[key], list) and len(p[key]) == len(ha['poses']): p[key][i] = q[key][k]
    j = json.dumps(ha).encode(); open(sys.argv[2], 'wb').write(bytes(a[:4]) + struct.pack('<I', len(j)) + j + bytes(a[ba:])); sys.exit()
out, files = sys.argv[1], sys.argv[2:]
SCALE = 1024
hdr = None; blob = []; at = 0


def put(a, axes):
    """a: (n, axes) of i16 or u8"""
    global at
    a = a.reshape(-1, axes); d = a.copy(); d[1:] = a[1:] - a[:-1]
    b = d.astype('<i2').view('u1').reshape(-1, 2).T.tobytes() if a.dtype == np.dtype('<i2') else d.T.tobytes()
    o = at; blob.append(b); at += len(b); return o


for f in files:
    raw = open(f, 'rb').read(); n = struct.unpack_from('<I', raw, 4)[0]; h = json.loads(raw[8:8 + n]); base = 8 + n
    if hdr is None: hdr = {**h, 'scale': SCALE, 'people': []}
    P = len(h['poses'])
    for p in h['people']:
        g = lambda k, t, c: np.frombuffer(raw, t, c, base + p[k]).copy()
        ix = g('index', '<u2', p['tris'] * 3).astype('<i4'); v = p['verts']
        q = dict(p); q['index'] = put(ix.astype('<i2'), 3)
        # (a hundredth of an inch and a degree and a half are as fine as anybody will look)
        near = lambda a: np.rint(a / (h['scale'] / SCALE)).astype('<i2')
        r = g('rest', '<i2', v * 4).reshape(-1, 4); r[:, :3] = near(r[:, :3]); q['rest'] = put(r, 4)
        q['pos'] = put(near(g('pos', '<i2', v * P * 3)), 3)
        n = g('nrm', 'u1', v * P * 4).reshape(-1, 4); i = n[:, :3].view('i1'); i[:] = np.clip(np.rint(i / 3.0) * 3, -126, 126); n[:, 3] = np.rint(n[:, 3] / 5.0) * 5; q['nrm'] = put(n, 4)
        hdr['people'].append(q)
j = json.dumps(hdr, separators=(',', ':')).encode()
z = gzip.compress(struct.pack('<I', len(j)) + j + b''.join(blob), 9, mtime=0)
open(out, 'wb').write(b'PPL2' + z)
print(out, len(z) // 1024, 'KB from', at // 1024, 'KB,', len(hdr['people']), 'people,', len(hdr['poses']), 'poses')
