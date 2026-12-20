"""Export the baked office (office_baked.blend, lightmaps already hooked into the emissive slot) as a
WebP-compressed GLB, and stamp its size into the manifest. Run by bake_export.py at the end of a bake,
or on its own to re-export without re-baking:
  blender -b $OFFICE_LAB/office_baked.blend -P export_glb.py -- [--webp-quality 90]"""
import bpy, json, os, sys
import numpy as np

LAB = os.environ.get('OFFICE_LAB', 'K:/office-lab').replace('\\', '/')
OUT = f'{LAB}/export'
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
QUALITY = int(argv[argv.index('--webp-quality') + 1]) if '--webp-quality' in argv else 90

# The WebP writer cannot take 16-bit / float / single-channel images (some Poly Haven roughness maps
# are 16-bit greyscale PNGs): the exporter then leaves a dataless image in the GLB and GLTFLoader
# throws. Convert every such image to an 8-bit RGBA copy first.
converted = 0
for img in list(bpy.data.images):
    if img.users == 0 or img.size[0] == 0 or img.name.startswith('lmf_'):
        continue
    if img.is_float or img.depth not in (24, 32) or img.channels < 3:
        w, h = img.size
        px = np.empty(w * h * 4, dtype=np.float32)
        img.pixels.foreach_get(px)
        n = bpy.data.images.new(f'{img.name}_8bit', w, h, alpha=img.channels == 4, float_buffer=False)
        n.colorspace_settings.name = img.colorspace_settings.name
        n.pixels.foreach_set(np.clip(px, 0.0, 1.0))
        n.pack()
        img.user_remap(n)
        converted += 1
print(f'converted {converted} images to 8-bit', flush=True)

sc = bpy.context.scene
for o in list(sc.objects):
    if o.type in ('LIGHT', 'CAMERA'):
        bpy.data.objects.remove(o)
os.makedirs(OUT, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=f'{OUT}/office.glb', export_format='GLB', export_extras=True, export_lights=False,
                          export_cameras=False, export_apply=True, export_yup=True,
                          # WebP (EXT_texture_webp, native in three.js' GLTFLoader): the PNG-lightmap GLB was ~90 MB;
                          # q90 keeps the lightmaps' smooth gradients free of banding at a fraction of the size.
                          export_image_format='WEBP', export_image_quality=QUALITY,
                          export_texcoords=True, export_normals=True, export_animations=False)
mpath = f'{OUT}/manifest.json'
manifest = json.load(open(mpath)) if os.path.exists(mpath) else {}
manifest['version'] = 2
manifest['glbBytes'] = os.path.getsize(f'{OUT}/office.glb')
json.dump(manifest, open(mpath, 'w'), indent=1)
print(f'exported office.glb {manifest["glbBytes"] / 1e6:.1f} MB', flush=True)
