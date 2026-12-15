"""Offline GEM-X bake. --gem points to private NPZs and marks.json outside the tree.
Each marks.json row under "shot" or "stride" contains a zero-based frame,
butt xy, top xy, lower xy and heel xy. The 360 x 210 inspection crops use
3.6 original pixels per pixel, starting at (570,150) and (150,150)
respectively. Only differences enter the fit. Joint indices, skate windows
and grip release belong to these two takes.
"""
import json
import math
from pathlib import Path

import numpy as np
from mathutils import Vector as V, Quaternion as Q, Matrix
import rig
import posekit as pk

X, Y, Z = map(V, ((1,0,0),(0,1,0),(0,0,1)))
SEG = {'hips':0,'spine':2,'chest':3,'neck':4,'head':6,
       'shoulder_L':11,'upperarm_L':12,'forearm_L':13,'hand_L':14,
       'shoulder_R':39,'upperarm_R':40,'forearm_R':41,'hand_R':42,
       'thigh_L':67,'shin_L':68,'foot_L':69,'thigh_R':72,'shin_R':73,'foot_R':74}


def basis(x,y,z):
    return Matrix((x,y,z)).transposed().to_quaternion()


def rotation(r, name):
    # GEM-X primary axis is X (negative for right limbs).
    s = -1 if name.endswith('_R') else 1
    a,b,c = [r @ v for v in (X,Y,Z)]
    part = name.split('_')[0]
    if part in ('thigh','shin'):
        return basis(c,-s*a,-s*b)
    if part == 'foot':
        return basis(c,-s*b,s*a) @ Q(X,-.55)
    if part == 'shoulder':
        return basis(s*a,-s*b,-c) @ Q(Z,s*.19)
    if part in ('upperarm','forearm','hand'):
        return basis(-c,-s*a,s*b)
    return basis(c,a,b)


def world(f,n,q):
    f.local[n] = f.wrot[rig.PARENT[n]].inverted() @ q
    f.wrot[n] = q


def ground(f):
    f.solve()
    f.pos_local['hips'].y -= min(p.y for s in 'LR' for p in pk.blade_points(f,'foot_'+s))
    f.solve()


def ice(f, shot, t):
    # Contact windows from the footage. Only constrain height, never x/z.
    if shot:
        left = np.interp(t,[40,47,55,63],[0,.06,.1,0])
        right = 0
    else:
        left = np.interp(t,[28,35,40,48],[0,.25,.3,0])
        right = np.interp(t,[75,81,85],[0,.18,.32])
    f.solve()
    for side,lift in zip('LR',(left,right)):
        n = 'foot_'+side
        q = f.wrot[n]
        z = q @ Z
        level = V((z.x,0,z.z)).normalized()
        contact = z.rotation_difference(level) @ q
        world(f,n,contact.slerp(q,min(1,lift*5)))
    # Project the two runner heights onto their measured difference with
    # minimum angular displacement of both leg chains.
    for _ in range(6):
        f.solve()
        heights = [min(p.y for p in pk.blade_points(f,'foot_'+s)) for s in 'LR']
        error = left-right-heights[0]+heights[1]
        grad = {}
        for s,sign in zip('LR',(1,-1)):
            for n,end in [('thigh_','shin_'),('shin_','foot_')]:
                grad[n+s] = sign*(f.wpos[end+s]-f.wpos[n+s]).cross(Y)
        pelvis = (f.wpos['thigh_L']-f.wpos['thigh_R']).cross(Y)
        scale = error/(.001+2.6*pelvis.length_squared+sum(v.length_squared for v in grad.values()))
        world(f,'hips',Q(pelvis.normalized(),2.6*pelvis.length*scale) @ f.wrot['hips'])
        world(f,'spine',f.wrot['spine'])
        for s in 'LR':
            foot = f.wrot['foot_'+s]
            for n in ['thigh_'+s,'shin_'+s]:
                v = grad[n]
                world(f,n,Q(v.normalized(),v.length*scale) @ f.wrot[n])
            world(f,'foot_'+s,foot)
    ground(f)


def body(rot, i, change, shot):
    f = pk.Fk(False)
    f.solve()
    for n,k in SEG.items():
        def get(t):
            return rotation(change @ Matrix(rot[t,k]).to_quaternion(),n)
        q = get(i)
        if 0 < i < len(rot)-1:
            q = q.slerp(get(i-1).slerp(get(i+1),.5),.32)
        world(f,n,q)
    ice(f,shot,i)
    return f


def fit(f, mark, shot, t, screen, px, free, prior=None):
    # Minimise changes to both wrists subject to fixed shaft length and reach.
    butt,top,low,heel = mark.reshape(4,2)
    g = rig.RIG['stickLen'] - pk.KNOB
    wrists = [f.wpos['hand_'+s] for s in 'RL']
    shoulders = [f.wpos['upperarm_'+s] for s in 'RL']
    elbows = [f.wpos['forearm_'+s] for s in 'RL']
    palms = [w + f.wrot['hand_'+s] @ pk.GRIP[s]['palm'] for w,s in zip(wrists,'RL')]
    line = palms[1]-palms[0]
    air = shot and t >= 40
    def ray(p):
        return screen.inverted() @ V((float(p[0])/px,-float(p[1])/px,0))
    obs = ray(heel-top)
    flat = V((line.x,0,line.z)).normalized()
    h = palms[0].y
    pitch = math.asin(min(.97,h/g)) if not air else math.asin(max(-.95,min(.95,-obs.y/g)))
    yaw = math.atan2(flat.x,flat.z)
    if free:
        yaw = .42
    reach = rig.RIG['upperArm']+rig.RIG['forearm']-.001
    def pose(v):
        x,z,a,b,gap,r,l,y = map(float,v)
        shaft = V((-math.sin(a)*math.cos(b),math.sin(b),-math.cos(a)*math.cos(b)))
        knob = V((x,y if air else .02+shaft.y*g,z))
        base = knob-shaft*g
        # Rotate palm normals around the shaft from the over/under hold.
        targets = []
        err = []
        for j,s in enumerate('RL'):
            if j and free:
                break
            gr = pk.GRIP[s]
            axis = gr['axis'].normalized()
            normal = X if not j else -X
            local = pk.stick_frame(axis,normal)
            hand = Q(shaft,l if j else r) @ pk.stick_frame(shaft,Y if j else -Y) @ local.inverted()
            w = knob-shaft*(gap*j)-hand @ gr['palm']
            targets.append((w,hand))
            err.extend(w-wrists[j])
            err.append(2.5*((w-elbows[j]).length-rig.RIG['forearm']))
            err.append(penalty*max(0,(w-shoulders[j]).length-reach))
            err.append(.22*(l if j else r))
        def image(p):
            p = screen @ p
            return np.array([p.x,-p.y])
        err.extend(.48*(image(-shaft*g)-(heel-top)/px))
        err.extend(.25*(image(-shaft*(g+pk.KNOB))-(heel-butt)/px))
        if not free:
            err.extend(.35*(image(-shaft*gap)-(low-top)/px))
        err.extend([.16*(gap-1.65),.2*(y-h),(2.4 if free else .25)*(a-yaw),16*min(0,base.y-.02)])
        if prior is not None:
            err.extend((v-prior)*[2,2,5,5,2,1,1,2])
        return np.array(err),targets,base,shaft
    v = np.array([palms[0].x,palms[0].z,yaw,pitch,1.65,0.,0.,h])
    if prior is not None:
        v = prior.copy()
    for iteration in range(28):
        penalty = (3,12,60,240)[iteration//7]
        e = pose(v)[0]
        jac = np.stack([(pose(v+d)[0]-e)/.001 for d in np.eye(8)*.001],axis=1)
        step = np.linalg.solve(jac.T@jac+.08*np.eye(8),jac.T@e)
        step /= max(1,np.linalg.norm(step)/.35)
        for fraction in (1,.5,.25,.125,.0625):
            trial = v-fraction*step
            trial[3:7] = np.clip(trial[3:7],[-1.1,.58,-1.4,-1.4],[1.4,2.55,1.4,1.4])
            if air:
                trial[7] = max(trial[7],.02+g*math.sin(trial[3]))
            residual = pose(trial)[0]
            if residual@residual < e@e:
                v = trial
                break
    if prior is None:
        return v
    # Final projection for near-straight arms at the reach boundary.
    for _ in range(12):
        def over(u):
            return np.array([(w-shoulders[j]).length-reach for j,(w,_) in enumerate(pose(u)[1])])
        excess = over(v)
        if max(excess)<.0001:
            break
        jac = np.stack([(over(v+d)-excess)/.001 for d in np.eye(8)*.001],axis=1)
        v -= np.linalg.lstsq(jac,np.maximum(0,excess),rcond=None)[0]
        if air:
            v[7] = max(v[7],.02+g*math.sin(v[3]))
    _,targets,base,shaft = pose(v)
    for i,(w,hand) in enumerate(targets):
        s = 'RL'[i]
        el,wr = pk.solve_two_bone(shoulders[i],w,rig.RIG['upperArm'],rig.RIG['forearm'],elbows[i])
        for name,delta in [('upperarm_',el-shoulders[i]),('forearm_',wr-el)]:
            q = f.wrot[name+s]
            world(f,name+s,(q @ -Y).rotation_difference(delta) @ q)
        world(f,'hand_'+s,hand)
    for n,fn in [('stick',pk.stick_frame),('stick_blade',pk.blade_frame)]:
        f.local[n] = fn(shaft,Z)
        f.pos_local[n] = base.copy()
    f.solve()


def loop(frames):
    def distance(a,b):
        return sum(1-abs(a.local[n].dot(b.local[n])) for n in SEG)
    # The clip ends during the second recovery. Include both pushes and
    # overlap the returning right leg with the incoming two-skate glide.
    i,j = min(((a,b) for a in range(4,13) for b in range(80,len(frames)-4)),
              key=lambda ij:sum(distance(frames[ij[0]+k],frames[ij[1]+k]) for k in range(-2,3)))
    print('stride phases',i,j)
    result = frames[i:j+1]
    for k in range(-4,5):
        a,b = frames[i+k],frames[j+k]
        f = pk.Fk(False)
        u = (k+4)/8
        u = u*u*(3-2*u)
        for n in f.local:
            f.local[n] = b.local[n].slerp(a.local[n],u)
            f.pos_local[n] = b.pos_local[n].lerp(a.pos_local[n],u)
        ground(f)
        result[k if k>=0 else k-1] = f
    # The last observed recovery is still moving fast when it meets the
    # opening glide. Smooth across the wrap, using neighbours on both sides.
    result.pop()
    for _ in range(3):
        prev = result.copy()
        for k in range(-4,5):
            a,b,c = prev[k-1],prev[k],prev[k+1]
            f = pk.Fk(False)
            for n in f.local:
                f.local[n] = b.local[n].slerp(a.local[n].slerp(c.local[n],.5),.5)
                f.pos_local[n] = b.pos_local[n].lerp(a.pos_local[n].lerp(c.pos_local[n],.5),.5)
            ground(f)
            result[k] = f
    # Blending the wrist and shaft independently opens the top grip.
    # Re-seat the knob, preserving shaft length and heel height.
    for k in range(-4,5):
        f = result[k]
        gr = pk.GRIP['R']
        palm = f.wpos['hand_R'] + f.wrot['hand_R'] @ gr['palm']
        g = rig.RIG['stickLen']-pk.KNOB
        old = f.wrot['stick'] @ Y
        sy = (palm.y-.02)/g
        axis = V((old.x,0,old.z)).normalized()*math.sqrt(1-sy*sy)+Y*sy
        for n,fn in [('stick',pk.stick_frame),('stick_blade',pk.blade_frame)]:
            f.pos_local[n] = palm-axis*g
            f.local[n] = fn(axis,Z)
        f.solve()
    result.append(result[0])
    return result


def author(directory, bake, only, out):
    path = Path(directory)
    marks = json.loads((path/'marks.json').read_text(encoding='utf-8-sig'))
    for name in ('stride','shot'):
        if not any(n.startswith('mc_'+name) for n in only):
            continue
        shot = name == 'shot'
        data = np.load(path/(name+'_motion.npz'))
        rot,j,cam = (data[k] for k in ('world_rot','world_joints','cam_joints'))
        change = Q(Y,-math.pi/2 if shot else math.pi/2)
        keys = np.array(marks[name])
        frames,measure,inputs = [],[],[]
        for t in range(len(j)):
            f = body(rot,t,change,shot)
            view = Q(X,math.pi) @ Matrix(data['cam_rot'][t,0]@rot[t,0].T).to_quaternion() @ change.inverted()
            px = float(data['K'][t,0,0]/cam[t,0,2]/3.6/3.55)
            mark = np.array([np.interp(t,keys[:,0],v) for v in keys.T[1:]])
            inputs.append((f,mark,shot,t,view,px,not shot and t>=63))
            frames.append(f)
            ref = {n:list(change @ V(j[t,k+1]-j[t,k]).normalized()) for n,k in SEG.items()
                   if n.split('_')[0] in ('thigh','shin','upperarm','forearm','head')}
            ref['trunk'] = list(change @ V(j[t,4]-j[t,0]).normalized())
            measure.append(dict(view=list(view),ref=ref,hip=list(map(float,cam[t,0]))))
        raw = np.array([fit(*args) for args in inputs])
        raw[:,2] = np.unwrap(raw[:,2])
        padded = np.pad(raw,((2,2),(0,0)),mode='edge')
        for t,args in enumerate(inputs):
            prior = np.average(padded[t:t+5],axis=0,weights=[1,4,6,4,1])
            fit(*args,prior)
        (Path(out)/(name+'.json')).write_text(json.dumps(measure))
        bake('mc_'+name,list(enumerate(frames)))
        if not shot and 'mc_stride_loop' in only:
            bake('mc_stride_loop',list(enumerate(loop(frames))))
