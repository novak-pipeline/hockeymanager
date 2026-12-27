"""The bought skater, untouched, on his own bones; our clips turn them. Blender: -- GODOT.glb skater.glb outdir clip:frac ..."""
import bpy,sys,math,os
from mathutils import Vector,Matrix,Quaternion
a=sys.argv[sys.argv.index('--')+1:]; own,ours,out=a[:3]; shots=a[3:]
bpy.ops.wm.read_homefile(use_empty=True)
sc=bpy.context.scene
bpy.ops.import_scene.gltf(filepath=own); T=[o for o in sc.objects]
bpy.ops.import_scene.gltf(filepath=ours); N=[o for o in sc.objects if o not in T]
tr=next(o for o in T if o.type=='ARMATURE'); ur=next(o for o in N if o.type=='ARMATURE')
for o in list(sc.objects):
    if o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
for o in sc.objects:
    if o in N or o.type=='ARMATURE': o.hide_render=True
print('CLIPS',[x.name for x in bpy.data.actions])
if ur.animation_data:
    for t in list(ur.animation_data.nla_tracks): ur.animation_data.nla_tracks.remove(t)
MAP={'Hips':'hips','Spine':'spine','Chest':'chest','UpperChest':'chest','Neck':'neck','Head':'head'}
for s,k in(('Left','L'),('Right','R')):
    MAP.update({s+'Shoulder':'shoulder_'+k,s+'UpperArm':'upperarm_'+k,s+'LowerArm':'forearm_'+k,s+'Hand':'hand_'+k,s+'UpperLeg':'thigh_'+k,s+'LowerLeg':'shin_'+k,s+'Foot':'foot_'+k})
KID={'UpperArm':'LowerArm','LowerArm':'Hand','UpperLeg':'LowerLeg','LowerLeg':'Foot'}
R=lambda o,m:(o.matrix_world@m).to_quaternion()
def pose(clip,f):
    act=bpy.data.actions[clip]; ur.animation_data_create(); ur.animation_data.action=act
    if act.slots: ur.animation_data.action_slot=act.slots[0]
    lo,hi=act.frame_range; sc.frame_set(int(lo+(hi-lo)*f)); bpy.context.view_layer.update()
    want={}
    for t,u in MAP.items():
        d=R(ur,ur.pose.bones[u].matrix)@R(ur,ur.data.bones[u].matrix_local).inverted()   # how far our bone has turned from its rest, in the world
        al=Quaternion()
        side=t.replace('Left','').replace('Right','')
        if side in KID or side=='Hand':
            p=t.replace(side,''); b=tr.data.bones
            kid=p+KID.get(side,'MiddleProximal')
            v=(tr.matrix_world.to_3x3()@(b[kid].head_local-b[t].head_local)).normalized()
            down=Vector((0,0,-1)); al=v.rotation_difference(down)
            if side in('UpperArm','LowerArm','Hand'):
                s=1 if p=='Left' else -1
                al=Quaternion((0,1,0),s*math.pi/2); w=al@v; al=w.rotation_difference(down)@al
        if side=='Shoulder': d=d@Quaternion((0,1,0),(1 if t[0]=='L' else -1)*math.radians(14))
        want[t]=d@al@R(tr,tr.data.bones[t].matrix_local)
    want['UpperChest']=want['UpperChest']; want['Chest']=want['Spine'].slerp(want['UpperChest'],.5)
    for b in tr.pose.bones: b.matrix_basis=Matrix()
    W=tr.matrix_world.to_quaternion().inverted()
    order=[b.name for b in tr.data.bones]
    for n in order:
        if n in want:
            bpy.context.view_layer.update(); b=tr.pose.bones[n]; b.matrix=Matrix.LocRotScale(b.matrix.translation,W@want[n],Vector((1,1,1)))
    bpy.context.view_layer.update()
    # half of the turn along each arm and thigh goes to its twist bone, so a sleeve doesn't wring at one joint
    for p in('Left','Right'):
        for fr in('Index','Middle','Ring','Little'):
            for j,g in(('Proximal',55),('Intermediate',70),('Distal',40)):
                b=tr.pose.bones[p+fr+j]; ax=(R(tr,b.matrix).inverted()@(want[p+'Hand']@R(tr,tr.data.bones[p+'Hand'].matrix_local).inverted()@Vector((0,1,0))))
                b.rotation_mode='QUATERNION'; b.rotation_quaternion=Quaternion(ax,math.radians(g)*(1 if p=='Left' else -1))
    bpy.context.view_layer.update()
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True
bg=next(n for n in w.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(.5,.55,.6,1); bg.inputs[1].default_value=.5
H=1.84; c=Vector((0,0,.9)); rig=bpy.data.objects.new('turn',None); sc.collection.objects.link(rig)
def light(n,p,e,s):
    l=bpy.data.lights.new(n,'AREA'); l.energy=e*H*H; l.size=s*H; o=bpy.data.objects.new(n,l); sc.collection.objects.link(o); o.location=Vector(p)*H+c; o.rotation_euler=(c-o.location).to_track_quat('-Z','Y').to_euler()
light('key',(-1.1,-1.4,1.2),60,.5); light('fill',(1.4,-1,.3),20,1); light('back',(.4,1.5,1.1),50,.5)
cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera=cam; cam.data.lens=62
sc.view_settings.view_transform='AgX'; sc.render.resolution_x=700; sc.render.resolution_y=800; sc.render.image_settings.file_format='JPEG'
for s in shots:
    clip,f=s.split(':'); pose(clip,float(f)); h=(tr.matrix_world@tr.pose.bones['Chest'].matrix).translation
    face=R(tr,tr.pose.bones['Hips'].matrix)@R(tr,tr.data.bones['Hips'].matrix_local).inverted()@Vector((0,-1,0)); a0=math.atan2(face.x,-face.y)
    for k,az in(('front',-20),('side',75),('back',160)):
        q=a0+math.radians(az); t=Vector((h.x,h.y,h.z-.33)); cam.location=t+Vector((math.sin(q)*4.1,-math.cos(q)*4.1,.45)); cam.rotation_euler=(t-cam.location).to_track_quat('-Z','Y').to_euler()
        sc.render.filepath=os.path.join(out,f'{clip}-{f}-{k}.jpg'); bpy.ops.render.render(write_still=True)
    print('SHOT',s)
