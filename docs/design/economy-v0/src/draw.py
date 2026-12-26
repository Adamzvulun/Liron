"""draw.py <what> <state> <size, such as 1920x1200> <out.webp> [supersample] [evening]: one picture, with the places of its parts beside it (.json)."""
import os, sys, json
what,state,size,out=sys.argv[1:5]; ss=float(sys.argv[5]) if len(sys.argv)>5 else 2; os.environ['SIZE']=size
import numpy as np
from pathlib import Path
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parent))
import kit
from ink import picture, load, blur
import dice
try: import rare
except ImportError: rare=None
scenes={**dice.SCENES,**(rare.SCENES if rare else {})}
c,sun,S=scenes[what](state) if state!='-' else scenes[what]()
exr=f'/tmp/economy-{os.getpid()}.exr'; c.shoot(exr,sun,ss)
cut=what in getattr(rare,'CUT',()); W,H=map(int,size.split('x'))
line=ss*getattr(c,'line',1); img=picture(exr,True,line,vignette=not cut and what not in('house','light'))
if 'evening' in sys.argv:
    a=np.asarray(img,'f')/255; em=load(exr)['d'][...,2]; g=np.where(np.isfinite(em),em,0).clip(0,1.6); near=(blur(g,45*ss)*5+blur(g,150*ss)*14).clip(0,1)
    keep=np.maximum(near*.9,(g>0)*1.)[...,None]; dark=a[...,:3]*np.array([.66,.52,.47]); a[...,:3]=dark+(a[...,:3]-dark)*keep; img=Image.fromarray((a.clip(0,1)*255+.5).astype('uint8'),'RGBA')
os.remove(exr); k=getattr(c,'scale',1); img=img.resize((round(W*k),round(H*k)),Image.LANCZOS)
if cut: img=img.crop(img.getchannel('A').getbbox())
elif what!='house': img=img.convert('RGB')
Path(out).parent.mkdir(parents=True,exist_ok=True); img.save(out,quality=88); json.dump(S,open(out.rsplit('.',1)[0]+'.json','w')); print(out,img.size)
