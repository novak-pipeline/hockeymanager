"""Small copies of the office's pictures, for a GM who opens the door before the room is ready: the room lights up in
these and the full pictures replace them a moment later (officeViewer.ts sharpen). System python + PIL, no Blender.

  python scripts/blender/office/first_look.py <export folder> [<folder with office_items.glb>]

Writes <export folder>/office_first.bin: u32 length, a JSON head {"room": {"bytes", "images": [[offset, length] | null]},
"items": ...}, then the webp files. "bytes" is the size of the .glb they were made from: another build's copies are not used."""
import io, json, os, struct, sys
from PIL import Image

LONG = 512

def pictures(path):
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n]); base = 28 + n
    for im in j.get('images', []):
        if 'bufferView' not in im:
            yield None
            continue
        v = j['bufferViews'][im['bufferView']]; s = base + v.get('byteOffset', 0)
        yield b[s:s + v['byteLength']]

def main():
    out = sys.argv[1]; items = os.path.join(sys.argv[2] if len(sys.argv) > 2 else out, 'office_items.glb')
    head, body = {}, bytearray()
    for name, path in (('room', os.path.join(out, 'office.glb')), ('items', items)):
        if not os.path.exists(path):
            continue
        rows = []
        for data in pictures(path):
            im = Image.open(io.BytesIO(data)) if data else None
            if im is None or max(im.size) <= LONG:
                rows.append(None)
                continue
            im = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'P') else 'RGB')
            k = LONG / max(im.size)
            f = io.BytesIO(); im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS).save(f, 'WEBP', quality=84, method=6)
            rows.append([len(body), f.tell()]); body += f.getvalue()
        head[name] = {'bytes': os.path.getsize(path), 'images': rows}
    h = json.dumps(head, separators=(',', ':')).encode()
    with open(os.path.join(out, 'office_first.bin'), 'wb') as f:
        f.write(struct.pack('<I', len(h)) + h + bytes(body))
    print('office_first.bin', 4 + len(h) + len(body) >> 10, 'KB')

main()
