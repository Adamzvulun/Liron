"""A model to flat shapes: what each part shows from the front and the back, as outlines with a color
place and a strength of light. No Blender render. Imports toon.py, which imports bpy (art/LICENSE)."""
import math, numpy as np, toon
from scipy.ndimage import binary_dilation
from toon import at
U,SS=150,4                                   # pixels a unit; and how much finer it looks than that
W,H,FX,FY=560,640,280,540                    # the sheet it is measured on; the data's 0,0 is the ground between the feet
PITCH=math.radians(30); VIEWS=dict(front=15,back=195)
RT=np.array([1,0,0.]); UP=np.array([0,math.sin(PITCH),math.cos(PITCH)]); EYE=np.array([0,-math.cos(PITCH),math.sin(PITCH)])
SUN=np.array([-.62,-.42,.66]); SUN/=np.linalg.norm(SUN)
LIGHTS=[1.04,1,.9,.8]                        # by how much a side faces the sun: over .62, .35, .02, and the rest
OUTLINE,THICK,THIN,CREASE=2.6,1.9,1.2,.9     # the ink's widths

def light(n): d=float(n@SUN); return 0 if d>.62 else 1 if d>.35 else 2 if d>.02 else 3
def px(p,view):
    """a point of a standing figure, in the data's pixels"""
    a=math.radians(VIEWS[view]); x,y,z=p; q=np.array([x*math.cos(a)-y*math.sin(a),x*math.sin(a)+y*math.cos(a),z]); return [round(float(U*(q@RT)),1),round(float(-U*(q@UP)),1)]
def built(view,draw,behind=None,**place):
    """the model `draw` makes, turned to a view; `behind` makes what only hides it. (model, what draw returned)"""
    for l in(toon.V,toon.F,toon.FC,toon.FI,toon.FL,toon.FE,toon.FS): l.clear()
    with at(rz=VIEWS[view]):
        with at(**place): got=draw()
        n=len(toon.F)
        if behind: behind()
    return (np.array(toon.V),[tuple(f) for f in toon.F],[c[0] for c in toon.FC],list(toon.FI),list(toon.FL),list(toon.FS),n),got
STEP={(1,0):((0,1),(1,0),(0,-1)),(0,1):((-1,0),(0,1),(1,0)),(-1,0):((0,-1),(-1,0),(0,1)),(0,-1):((1,0),(0,-1),(-1,0))}   # right, ahead, left
def loops(mask):
    """the mask's outlines, holes too, as closed walks along its pixels' sides with the inside on the right"""
    m=np.pad(mask,1); edges={}
    for dy,dx,a,b in((-1,0,(0,0),(1,0)),(0,1,(1,0),(1,1)),(1,0,(1,1),(0,1)),(0,-1,(0,1),(0,0))):   # the four sides: which neighbor is outside, from, to
        for y,x in zip(*np.nonzero(m&~np.roll(m,(-dy,-dx),(0,1)))): edges.setdefault((int(x)-1+a[0],int(y)-1+a[1]),[]).append((b[0]-a[0],b[1]-a[1]))
    while edges:
        p=start=next(iter(edges)); d=edges[p][0]; walk=[]
        while True:
            d=next(t for t in STEP[d] if t in edges.get(p,()))   # where two pixels meet at a corner, turn right
            edges[p].remove(d)
            if not edges[p]: del edges[p]
            walk.append(p); p=(p[0]+d[0],p[1]+d[1])
            if p==start: break
        yield np.array(walk,float)
def simplify(c,eps):
    """Douglas and Peucker's: only the corners that keep a closed line within eps"""
    far=int(((c-c[0])**2).sum(1).argmax()); c=np.vstack([c,c[:1]]); keep={0,far}; todo=[(0,far),(far,len(c)-1)]
    while todo:
        i,j=todo.pop()
        if j-i<2: continue
        a,b=c[i],c[j]; u=b-a; q=c[i+1:j]-a; t=np.clip(q@u/max(1e-9,u@u),0,1); far=np.hypot(*(q-t[:,None]*u).T); k=int(far.argmax())
        if far[k]>eps: keep.add(i+1+k); todo+=[(i,i+1+k),(i+1+k,j)]
    return c[sorted(keep)]
def contours(mask,eps):
    out=[]
    for c in loops(mask):
        x,y=c.T
        if abs(x@np.roll(y,1)-y@np.roll(x,1))/2<6*SS: continue
        c=simplify((c+np.roll(c,-1,0))/2,eps*SS)   # the middles of the sides: a slant is a line, not stairs
        if len(c)>2: out.append('M'+'L'.join(f'{x:g} {y:g}' for x,y in np.round(c/SS-(FX,FY),1)+0.)+'z')
    return ''.join(out)
def shapes(model,only=None,without=()):
    """the model's shapes, back to front. `only`, `without`: ids to draw, or to leave out as if not there"""
    V,F,FC,FI,FL,FS,shown=model
    P=np.stack([FX+U*(V@RT),FY-U*(V@UP)],1)*SS; Z=V@EYE; zb=np.full((H*SS,W*SS),-1e9); lab=np.full(zb.shape,-1); N=[]
    mine=lambda k: k<shown and FI[k] not in without and(only is None or FI[k] in only)
    for k,f in enumerate(F):
        q=V[list(f)]; n=sum((np.cross(q[i]-q[0],q[i+1]-q[0]) for i in range(1,len(f)-1)),np.zeros(3)); n/=max(1e-9,np.linalg.norm(n)); N.append(n)
        if n@EYE<=1e-4 or(k<shown and not mine(k)): continue
        for i in range(1,len(f)-1):
            t=[f[0],f[i],f[i+1]]; p=P[t]; x0,y0=np.floor(p.min(0)).astype(int); x1,y1=np.ceil(p.max(0)).astype(int)+1
            assert x0>=0 and y0>=0 and x1<W*SS and y1<H*SS,'the model leaves the sheet'
            d=(p[1]-p[0])[0]*(p[2]-p[0])[1]-(p[1]-p[0])[1]*(p[2]-p[0])[0]
            if abs(d)<1e-9: continue
            yy,xx=np.mgrid[y0:y1,x0:x1]; X,Y=xx-p[0][0],yy-p[0][1]; b=(X*(p[2]-p[0])[1]-Y*(p[2]-p[0])[0])/d; c=(Y*(p[1]-p[0])[0]-X*(p[1]-p[0])[1])/d
            z=Z[t[0]]+b*(Z[t[1]]-Z[t[0]])+c*(Z[t[2]]-Z[t[0]]); s=(slice(y0,y1),slice(x0,x1)); m=(b>=-1e-3)&(c>=-1e-3)&(b+c<=1.001)&(z>zb[s]); zb[s][m]=z[m]; lab[s][m]=k
    lab[lab>=shown]=-1; ids=np.array(FI+[-1])[lab]; seen=[int(i) for i in np.unique(ids) if i>=0]; T=np.array([light(n) for n in N]+[0])[lab]; first={i:FI.index(i) for i in seen}; out=[]
    def shape(place,l,line,d,**more):
        if d: out.append(dict(place=place,light=l,line=line,d=d,**more))
    bare=[i for i in seen if FL[first[i]]<=.05]; under={}      # eyes, nose, mouth: no line of their own, so what they lie on is drawn whole beneath them
    shape('ink',1,OUTLINE,contours((ids>=0)&~np.isin(ids,bare),.35))
    for i in bare:
        m=ids==i; r=ids[binary_dilation(m,np.ones((5,5)))&~m]; r=[x for x in r if x>=0 and x not in bare]
        if r: under.setdefault(max(set(r),key=r.count),[]).append(m)
    for i in [i for i in seen if i not in bare]+bare:          # one shape a strength of light; the first lies under the whole
        k=first[i]; m=ids==i; ts=sorted({int(t) for t in T[m]},key=lambda t:-(T[m]==t).sum()); whole=np.any([m]+under.get(i,[]),0)
        for j,t in enumerate(ts): shape(FC[k],t,(THICK if FL[k]>.65 else THIN) if j==0 and FL[k]>.05 else 0,contours(whole if j==0 else m&(T==t),.3))
    edge={}
    for k,f in enumerate(F):
        for u,v in zip(f,f[1:]+f[:1]): edge.setdefault((FI[k],*sorted((u,v))),[]).append(k)
    lines=[]
    for (i,u,v),fs in edge.items():
        k=fs[0]
        if FS[k] or FL[k]<=.05 or not mine(k) or len(fs)!=2: continue
        n1,n2=N[fs[0]],N[fs[1]]
        if not(n1@EYE>0 or n2@EYE>0) or(n1@n2>.62 and(n1@EYE>0)==(n2@EYE>0)) or (n1@EYE>0)!=(n2@EYE>0): continue
        p,q=P[u],P[v]; m=max(2,int(np.hypot(*(q-p))/SS)); r=[]
        for t in np.linspace(0,1,m):
            x,y=np.rint(p+(q-p)*t).astype(int)
            if np.isin(lab[max(0,y-3):y+4,max(0,x-3):x+4],fs).any(): r.append(t)
        if len(r)>2: a,b=((p+(q-p)*t)/SS-(FX,FY) for t in(r[0],r[-1])); lines.append(f'M{a[0]:.1f} {a[1]:.1f}L{b[0]:.1f} {b[1]:.1f}')
    shape('ink',1,CREASE,''.join(lines),open=True)
    return out
