# Encode PNG frames to H.264 MP4 with Blender's bundled FFmpeg (no system ffmpeg needed).
#   blender -b --factory-startup -P scripts/dev/office-harness/encode_clip.py -- <frames_dir> <out.mp4> [fps]
import bpy, sys, os
a = sys.argv[sys.argv.index('--') + 1:]
frames, out = a[0], a[1]
fps = int(a[2]) if len(a) > 2 else 30
files = sorted(f for f in os.listdir(frames) if f.endswith('.png'))
sc = bpy.context.scene
sc.sequence_editor_create()
seqs = sc.sequence_editor.strips if hasattr(sc.sequence_editor, 'strips') else sc.sequence_editor.sequences
st = seqs.new_image(name='frames', filepath=os.path.join(frames, files[0]), channel=1, frame_start=1)
for f in files[1:]:
    st.elements.append(f)
sc.frame_start, sc.frame_end = 1, len(files)
sc.render.fps = fps
from bpy_extras.image_utils import load_image
im = load_image(os.path.join(frames, files[0]))
sc.render.resolution_x, sc.render.resolution_y = im.size[0], im.size[1]
sc.render.resolution_percentage = 100
if hasattr(sc.render.image_settings, 'media_type'):
    sc.render.image_settings.media_type = 'VIDEO'
sc.render.image_settings.file_format = 'FFMPEG'
ff = sc.render.ffmpeg
ff.format = 'MPEG4'; ff.codec = 'H264'; ff.constant_rate_factor = 'HIGH'; ff.ffmpeg_preset = 'GOOD'
sc.view_settings.view_transform = 'Standard'
sc.render.filepath = out
bpy.ops.render.render(animation=True)
print('wrote', out)
