"""OIDN-denoise baked lightmap EXRs through the compositor (Blender 5 API).
  blender -b --factory-startup -P denoise_lm.py -- in.exr out.exr
The island margins (bake EXTEND) keep the filter from pulling black across seams."""
import bpy, sys
a = sys.argv[sys.argv.index('--') + 1:]
src, dst = a[0], a[1]
sc = bpy.context.scene
img = bpy.data.images.load(src)
w, h = img.size
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
try:
    sc.render.engine = 'BLENDER_WORKBENCH'
except TypeError:
    pass
ng = bpy.data.node_groups.new('denoise', 'CompositorNodeTree')
sc.compositing_node_group = ng
n_img = ng.nodes.new('CompositorNodeImage'); n_img.image = img
n_dn = ng.nodes.new('CompositorNodeDenoise')
for k in ('prefilter', 'quality'):
    pass
out = ng.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
n_out = ng.nodes.new('NodeGroupOutput')
ng.links.new(n_img.outputs['Image'], n_dn.inputs['Image'])
ng.links.new(n_dn.outputs['Image'], n_out.inputs[0])
# HDR flag so values > 1 survive
for inp in n_dn.inputs:
    if inp.name.lower().startswith('hdr') and hasattr(inp, 'default_value'):
        inp.default_value = True
sc.render.image_settings.file_format = 'OPEN_EXR'
sc.render.image_settings.color_depth = '32'
sc.view_settings.view_transform = 'Standard'
sc.render.filepath = dst
sc.render.use_compositing = True
sc.render.use_sequencer = False
# empty scene render; the compositor result is what gets written
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
bpy.ops.render.render(write_still=True)
print('denoised', dst, [i.name for i in n_dn.inputs])
