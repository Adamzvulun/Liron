"""passes in, a drawn picture out"""
import OpenEXR, numpy as np
from PIL import Image
from scipy import ndimage as nd
def load(f):
    ch={k:v for q in OpenEXR.File(f,separate_channels=True).parts for k,v in q.channels.items()}; g=lambda n:next(np.asarray(v.pixels,'f') for k,v in ch.items() if k.endswith(n) and '.' in k)
    keys=list(ch)
    def p(*c):
        for k in keys:
            if k.endswith(c[0]): b=k[:-len(c[0])]; return np.stack([np.asarray(ch[b+x].pixels,'f') for x in c],-1)
        raise KeyError((c,keys))
    return dict(c=p('.c.R','.c.G','.c.B'),d=p('.d.R','.d.G','.d.B'),n=p('Normal.X','Normal.Y','Normal.Z'),z=p('Depth.Z' if any(k.endswith('Depth.Z') for k in keys) else 'Depth.V')[...,0],
        l=p('DiffDir.R','DiffDir.G','DiffDir.B')[...,0] if any(k.endswith('DiffDir.R') for k in keys) else p('Diffuse Direct.R','Diffuse Direct.G','Diffuse Direct.B')[...,0],pos=p('Position.X','Position.Y','Position.Z'))
def noise(h,w,s,seed,o=2):
    q=np.random.default_rng(seed); r=np.zeros((h,w),'f')
    for k in range(o):
        c=s/2**k; g=q.standard_normal((int(h/c)+4,int(w/c)+4)); r+=nd.map_coordinates(g,np.stack(np.meshgrid(np.arange(h)/c+1,np.arange(w)/c+1,indexing='ij')),order=3)/2**k
    return r
h2=lambda h:np.array([int(h[i:i+2],16)/255 for i in(1,3,5)],'f')
def disk(m,r): return nd.distance_transform_edt(~m)<=r
def edges(P,crease=.55,gap=.06):
    """thick: one thing in front of another; thin: parts and corners of the same thing"""
    d,n,z=P['d'],P['n'],P['z']; i=np.round(d[...,0]*1000).astype(int); lw=d[...,1]; far=np.where(z>1e4,1e4,z); thick=np.zeros(z.shape,bool); thin=[np.zeros(z.shape,bool) for _ in range(2)]
    for ax in(0,1):
        a=tuple(slice(None,-1) if k==ax else slice(None) for k in(0,1)); b=tuple(slice(1,None) if k==ax else slice(None) for k in(0,1))
        di=i[a]!=i[b]; dn=(n[a]*n[b]).sum(-1)<crease; dz=np.abs(far[a]-far[b])>gap*np.minimum(far[a],far[b]); la,lb=np.where(i[a]>0,lw[a],-1),np.where(i[b]>0,lw[b],-1); w=np.where(la<0,lb,np.where(lb<0,la,np.minimum(la,lb))); ok=w>.05
        thick[a]|=di&dz&ok&(w>.5); e=(di|(dn&(i[a]>0)))&ok; thin[0][a]|=e&(w>.65); thin[1][a]|=e
    return thick,thin[0],thin[1]
def warp(P,amp,s,seed):
    h,w=P['z'].shape; dy,dx=noise(h,w,s,seed)*amp,noise(h,w,s,seed+1)*amp; yy,xx=np.mgrid[0:h,0:w]; a=np.clip(np.rint(yy+dy),0,h-1).astype(int); b=np.clip(np.rint(xx+dx),0,w-1).astype(int); return {k:v[a,b] for k,v in P.items()}
def blur(m,s,k=8):
    small=nd.zoom(m,1/k,order=1); g=nd.gaussian_filter(small,s/k); return nd.zoom(g,(m.shape[0]/g.shape[0],m.shape[1]/g.shape[1]),order=1)
def save(img,f,ss=2): h,w=img.shape[:2]; Image.fromarray((np.clip(img,0,1)*255+.5).astype('uint8')).resize((w//ss,h//ss),Image.LANCZOS).save(f)
