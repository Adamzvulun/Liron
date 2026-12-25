"""python3 figs.py <folder>: each person of people.py as a flat SVG, straight from the model, no Blender render.
Feet at (200,500) of a 760x580 box, 150 a unit. turn.py draws each part on its own instead, as an app that dresses and moves the figure would."""
import sys, os, math, numpy as np, cv2
import people, toon
from people import folk,YOU,NOUR,FOLK,BUILD,at
U,SS=150,4; PITCH,LINE=(float(os.environ.get(k,d)) for k,d in(('PITCH',30),('LINE',1))); W,H,FX,FY=760,580,200,500; INK='#2A1810'; a=math.radians(PITCH)
RT=np.array([1,0,0.]); UP=np.array([0,math.sin(a),math.cos(a)]); TO=np.array([0,-math.cos(a),math.sin(a)])   # right, up, toward the eye
SUN=np.array([-.62,-.42,.66]); SUN/=np.linalg.norm(SUN)
CAST=dict(you=(YOU,1,15),nour=(NOUR,1,-20),basma=(FOLK[0],1,18),omar=(FOLK[3],1,18),lina=(FOLK[2],1,18),sam=(FOLK[1],1,18),f4=(FOLK[4],1,14),f5=(FOLK[5],1,14),f6=(FOLK[6],1,14),f7=(FOLK[7],1,14))
def model(o,k,rz):
    for l in(toon.V,toon.F,toon.FC,toon.FI,toon.FL,toon.FE,toon.FS): l.clear()
    with at(0,0,0,rz,k): folk(o,BUILD['cut'])
    V=np.array(toon.V); return V,[tuple(f) for f in toon.F],list(toon.FC),list(toon.FI),list(toon.FL),list(toon.FS)
def hexc(c): return '#%02X%02X%02X'%tuple(int(min(1,max(0,x))*255+.5) for x in c)
def tone(n):
    d=float(n@SUN); return 1.04 if d>.62 else 1 if d>.35 else .9 if d>.02 else .8
def path(poly): return 'M'+'L'.join(f'{x:g} {y:g}' for x,y in poly)+'z'
def contours(mask,eps):
    cs,_=cv2.findContours(mask.astype('u1'),cv2.RETR_CCOMP,cv2.CHAIN_APPROX_NONE); out=[]
    for c in cs:
        if cv2.contourArea(c)<6*SS: continue
        c=cv2.approxPolyDP(c,eps*SS,True)[:,0]
        if len(c)>2: out.append(path(np.round((c+.5)/SS,1)))
    return ''.join(out)
def draw(V,F,FC,FI,FL,FS,keep=None):
    P=np.stack([FX+U*(V@RT),FY-U*(V@UP)],1)*SS; Z=V@TO; zb=np.full((H*SS,W*SS),-1e9); lab=np.full(zb.shape,-1); N=[]
    for k,f in enumerate(F):
        q=V[list(f)]; n=sum((np.cross(q[i]-q[0],q[i+1]-q[0]) for i in range(1,len(f)-1)),np.zeros(3)); n/=max(1e-9,np.linalg.norm(n)); N.append(n)
        if n@TO<=1e-4 or(keep is not None and FI[k] not in keep): continue
        for i in range(1,len(f)-1):
            t=[f[0],f[i],f[i+1]]; p=P[t]; x0,y0=np.floor(p.min(0)).astype(int); x1,y1=np.ceil(p.max(0)).astype(int)+1; x0,y0=max(x0,0),max(y0,0)
            d=(p[1]-p[0])[0]*(p[2]-p[0])[1]-(p[1]-p[0])[1]*(p[2]-p[0])[0]
            if abs(d)<1e-9: continue
            yy,xx=np.mgrid[y0:y1,x0:x1]; X,Y=xx-p[0][0],yy-p[0][1]; b=(X*(p[2]-p[0])[1]-Y*(p[2]-p[0])[0])/d; c=(Y*(p[1]-p[0])[0]-X*(p[1]-p[0])[1])/d
            z=Z[t[0]]+b*(Z[t[1]]-Z[t[0]])+c*(Z[t[2]]-Z[t[0]]); s=(slice(y0,y1),slice(x0,x1)); m=(b>=-1e-3)&(c>=-1e-3)&(b+c<=1.001)&(z>zb[s]); zb[s][m]=z[m]; lab[s][m]=k
    ids=np.array(FI+[-1])[lab]; out=[]; seen=[i for i in np.unique(ids) if i>=0]; Tn=np.array([tone(n) for n in N]+[0]); T=Tn[lab]; first={i:FI.index(i) for i in seen}
    alls=ids>=0; out.append(f'<path d="{contours(alls,.35)}" fill="{INK}" stroke="{INK}" stroke-width="{2.6*LINE:g}"/>')
    bare=[i for i in seen if FL[first[i]]<=.05]; under={}      # eyes, nose, mouth: no line of their own, so what they lie on is drawn whole beneath them
    for i in bare:
        m=ids==i; r=ids[(cv2.dilate(m.astype('u1'),np.ones((5,5)))>0)&~m]; r=[x for x in r if x>=0 and x not in bare]
        if r: under.setdefault(max(set(r),key=r.count),[]).append(m)
    for i in [i for i in seen if i not in bare]+bare:                                   # fills, one path a tone; the first tone lies under the whole part
        k=first[i]; m=ids==i; ts=sorted({t for t in T[m]},key=lambda t:-(T[m]==t).sum()); whole=np.any([m]+under.get(i,[]),0); c=np.array(FC[k])
        for j,t in enumerate(ts):
            d=contours(whole if j==0 else m&(T==t),.3)
            if d: g=t+(1-t)*np.array([.1,0,.1]); col=hexc(c*g); out.append(f'<path d="{d}" fill="{col}" stroke="{INK if j==0 and FL[k]>.05 else col}" stroke-width="{(1.9 if FL[k]>.65 else 1.2)*LINE if j==0 and FL[k]>.05 else .5}"/>')
    edge={}
    for k,f in enumerate(F):
        for u,v in zip(f,f[1:]+f[:1]): edge.setdefault((FI[k],)+tuple(sorted((u,v))),[]).append(k)
    lines=[]
    for (i,u,v),fs in edge.items():
        k=fs[0]
        if FS[k] or FL[k]<=.05 or(keep is not None and i not in keep) or len(fs)!=2: continue
        n1,n2=N[fs[0]],N[fs[1]]
        if not(n1@TO>0 or n2@TO>0) or(n1@n2>.62 and(n1@TO>0)==(n2@TO>0)) or (n1@TO>0)!=(n2@TO>0): continue
        p,q=P[u],P[v]; m=max(2,int(np.hypot(*(q-p))/SS)); vis=[]
        for t in np.linspace(0,1,m):
            x,y=np.rint(p+(q-p)*t).astype(int); w=lab[max(0,y-3):y+4,max(0,x-3):x+4]; vis.append(bool(np.isin(w,fs).any()))
        r=[t for t,s in zip(np.linspace(0,1,m),vis) if s]
        if len(r)>2: A,B=(p+(q-p)*r[0])/SS,(p+(q-p)*r[-1])/SS; lines.append(f'M{A[0]:.1f} {A[1]:.1f}L{B[0]:.1f} {B[1]:.1f}')
    if lines: out.append(f'<path d="{"".join(lines)}" fill="none" stroke="{INK}" stroke-width="{.9*LINE:g}"/>')
    return ''.join(out)
def shadow(V,F):
    """the whole figure thrown on the ground, as one flat shape"""
    G=V-np.outer(V[:,2]/SUN[2],SUN); p=np.rint(np.stack([FX+U*(G@RT),FY-U*(G@UP)],1)*SS).astype(int); m=np.zeros((H*SS,W*SS),'u1')
    for f in F: cv2.fillConvexPoly(m,cv2.convexHull(p[list(f)]),1)
    return f'<path d="{contours(m>0,.8)}" fill="#5A3418" opacity=".28"/>'
if __name__=='__main__':
    for n,(o,k,rz) in CAST.items():
        V,F,FC,FI,FL,FS=M=model(o,k,rz); s=shadow(V,F)+draw(*M)
        open(f'{sys.argv[1]}/{n}.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" stroke-linejoin="round" stroke-linecap="round">{s}</svg>'); 
        if n=='nour': open(f'{sys.argv[1]}/nour-walk.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="4 74 268 436" width="268" height="436" stroke-linejoin="round" stroke-linecap="round">{s[s.index("/>")+2:]}</svg>')   # for the landing page's trail
        print(n,len(F),'faces',s.count('<path'),'paths',len(s)//1000,'kB')
