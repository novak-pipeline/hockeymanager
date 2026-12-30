"""The man with no picture: a drawn head in the pool's shirt, so he can wear his club's sweater. Writes nobody.a28 into the pack.

  python scripts/faces/nobody.py [<pack folder>] [--look <file.png>]   (--look draws it there and leaves the pack alone)
"""
import shutil
import sys

import cv2
import numpy as np
from PIL import Image
args = [a for a in sys.argv[1:]]
look = args.pop(args.index('--look') + 1) if '--look' in args else None
if look: args.remove('--look')
E=(args[0] if args else 'K:/facegen-lab/export').rstrip('/')+'/'; k='dhm-0001.a28'
im=cv2.cvtColor(np.array(Image.open(E+f'large/{k}.webp').convert('RGB')),4); H,W=im.shape[:2]
mk=np.array(Image.open(E+f'large/{k}.mask.webp').convert('RGB').resize((W,H)))[...,0]
S=2; h=np.zeros((H*S,W*S),np.uint8); P=lambda x,y:(int(x*W*S),int(y*H*S))
def ell(x,y,rx,ry,ang=0): cv2.ellipse(h,P(x,y),P(rx,ry),ang,0,360,255,-1)
ell(.5,.30,.205,.215); ell(.5,.43,.165,.235); ell(.5,.37,.2,.2)
for s in(-1,1): ell(.5+s*.2,.42,.022,.05,s*8)
cv2.fillPoly(h,[np.array([P(.362,.55),P(.352,.68),P(.30,.70),P(.27,.9),P(.73,.9),P(.70,.70),P(.648,.68),P(.638,.55)])],255)
h=cv2.resize(cv2.GaussianBlur(h,(0,0),7),(W,H),interpolation=cv2.INTER_AREA).astype(np.float32)/255; a=np.clip((h-.5)*9+.5,0,1)[...,None]
shirt=cv2.GaussianBlur((mk>90).astype(np.float32),(0,0),1)[...,None]
yy,xx=np.mgrid[0:H,0:W]/H; back=(np.array([150,142,124],float)*(1.12-.45*np.hypot(xx-.5,yy-.35))[...,None])
head=np.array([66,54,44],float)*(1.15-.4*yy)[...,None]
o=(back*(1-a)+head*a)*(1-shirt)+im*shirt
o+=np.random.default_rng(1).normal(0,1,o.shape[:2])[...,None]
p=Image.fromarray(cv2.cvtColor(o.clip(0,255).astype(np.uint8),4))
if look:
    p.save(look)
else:
    p.save(E+'large/nobody.a28.webp','WEBP',quality=88,method=6); p.resize((256,256),Image.LANCZOS).save(E+'faces/nobody.a28.webp','WEBP',quality=88,method=6)
    shutil.copyfile(E+f'large/{k}.mask.webp',E+'large/nobody.a28.mask.webp'); shutil.copyfile(E+f'faces/{k}.mask.png',E+'faces/nobody.a28.mask.png'); print('in the pack')
