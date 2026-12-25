"""Flat ink-and-color drawing: smooth outlines from a few points, one light side and one dark side."""
import math
INK='#2A1810'; B=[1]
def rgb(h): return [int(h[i:i+2],16) for i in(1,3,5)]
def mix(a,b,t): return '#'+''.join('%02x'%round(x+(y-x)*t) for x,y in zip(rgb(a),rgb(b)))
def dark(c,t=.3): return mix(c,'#3a1238',t)
def curve(p,closed=True,k=.5):
    """points (x,y) are smooth, (x,y,1) are corners"""
    n=len(p); g=lambda i:p[i%n] if closed else p[max(0,min(n-1,i))]; s='M%.1f %.1f'%p[0][:2]
    for i in range(n if closed else n-1):
        a,b,c,d=g(i-1),g(i),g(i+1),g(i+2); t=k/1.5
        c1=b[:2] if len(b)>2 else (b[0]+(c[0]-a[0])*t/1.0*.5,b[1]+(c[1]-a[1])*t*.5); c2=c[:2] if len(c)>2 else (c[0]-(d[0]-b[0])*t*.5,c[1]-(d[1]-b[1])*t*.5)
        s+='C%.1f %.1f %.1f %.1f %.1f %.1f'%(*c1,*c2,*c[:2])
    return s+('Z' if closed else '')
def limb(p,w,cap=0):
    """a tapering limb through p with half widths w"""
    L,R=[],[]; n=len(p)
    for i in range(n):
        a,b=p[max(0,i-1)],p[min(n-1,i+1)]; dx,dy=b[0]-a[0],b[1]-a[1]; l=math.hypot(dx,dy) or 1; q=1
        L.append((p[i][0]-dy/l*w[i],p[i][1]+dx/l*w[i])+((1,) if i in(0,n-1) else ())); R.append((p[i][0]+dy/l*w[i],p[i][1]-dx/l*w[i])+((1,) if i in(0,n-1) else ()))
    if cap: dx,dy=p[0][0]-p[1][0],p[0][1]-p[1][1]; l=math.hypot(dx,dy); L[0]=L[0][:2]; R[0]=R[0][:2]; return curve(L+R[::-1]+[(p[0][0]+dx/l*w[0]*.8,p[0][1]+dy/l*w[0]*.8)])
    return curve(L+R[::-1])
class Fig:
    n=0
    def __init__(s,ink=3.2,sh=7,flip=1): s.o=[]; s.ink=ink; s.sh=sh; s.f=flip; s.sil=[]
    def part(s,d,c,ink=None,sh=None,line=True,rot=None):
        Fig.n+=1; i=Fig.n; sh=s.sh if sh is None else sh; ink=s.ink if ink is None else ink; t=f' transform="rotate({rot[0]} {rot[1]} {rot[2]})"' if rot else ''
        s.sil.append(f'<path d="{d}"{t}/>'); g=f'<g{t}><path d="{d}" fill="{c}"/>'
        if sh: g+=f'<clipPath id="k{i}"><path d="{d}"/></clipPath><mask id="m{i}" maskUnits="userSpaceOnUse" x="-400" y="-700" width="800" height="900"><rect x="-400" y="-700" width="800" height="900" fill="#fff"/><path d="{d}" fill="#000" transform="translate({-sh*s.f} {-sh*.25})"/></mask><g clip-path="url(#k{i})"><path d="{d}" fill="{dark(c)}" mask="url(#m{i})"/></g>'
        if line: g+=f'<path d="{d}" fill="none" stroke="{INK}" stroke-width="{ink*B[0]}" stroke-linejoin="round"/>'
        s.o.append(g+'</g>')
    def flat(s,d,c): s.o.append(f'<path d="{d}" fill="{c}"/>')
    def line(s,p,w=2.2,c=INK,k=.5): s.o.append(f'<path d="{curve(p,False,k)}" fill="none" stroke="{c}" stroke-width="{w*(1+(B[0]-1)*.5)}" stroke-linecap="round" stroke-linejoin="round"/>')
    def at(s,x,y,k=1,shadow=True):
        a=''
        if shadow: a=f'<g transform="translate({x} {y}) scale({k}) matrix({s.f} 0 -.95 .30 0 0)" fill="#6b3a20" opacity=".34">'+''.join(s.sil)+'</g>'
        return a+f'<g transform="translate({x} {y}) scale({k*s.f} {k})">'+''.join(s.o)+'</g>'
def lantern(f,x,y,k=1):
    P=lambda q:[(x+a*k,y+b*k,1) for a,b in q]
    f.line([(x,y-34*k),(x,y-22*k)],2.4); f.part(curve(P([(-11,0),(11,0),(9,26),(-9,26)])),'#FFE08A',sh=0); f.line([(x,y),(x,y+26*k)],1.8); f.part(curve(P([(-17,1),(0,-23),(17,1)])),'#4A3527',sh=4*k); f.part(curve(P([(-13,26),(13,26),(13,33),(-13,33)])),'#4A3527',sh=0)
def poly(p,r=6):
    """straight sides, corners eased by r"""
    s='';n=len(p)
    for i in range(n):
        a,b,c=p[i-1],p[i],p[(i+1)%n]; q=b[2] if len(b)>2 else r
        def t(u):
            l=math.hypot(u[0]-b[0],u[1]-b[1]); k=min(q,l*.48)/l; return b[0]+(u[0]-b[0])*k,b[1]+(u[1]-b[1])*k
        x,y=t(a),t(c); s+=('L' if s else 'M')+'%.1f %.1fQ%.1f %.1f %.1f %.1f'%(*x,*b[:2],*y)
    return s+'Z'
