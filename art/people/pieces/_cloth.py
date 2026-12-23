"""What the clothes, trousers and footwear share. Sizes follow model.py's torso, arm, leg and shoe.
"""
import model as m
from model import LEG, TOP, SEAT, BACK, SHOULDER, Vector, box, limb, loft, newid, up, wedge
import re
import parts as _p

# A dressed figure wears several pieces, so a piece's shapes are cut down after flat.py makes them.
MAIN={'tunic_cloth','vest_cloth','tatreez_black','robe_cloth','coat_cloth','operator_cloth','shawl_wool','sash_red',
    'breeches_tan','sirwal_cloth','goldsirwal_cloth','silks_indigo','boots_leather','riding_black','slippers_gold','skin'}
def area_box(d):
    area=0; every=[]
    for sub in re.findall(r'M([^Mz]+)',d):
        q=[tuple(map(float,p.split())) for p in sub.split('L')]; every+=q; area+=sum(a*d_-c*b for(a,b),(c,d_) in zip(q,q[1:]+q[:1]))/2
    x,y=zip(*every); return abs(area),(min(x),min(y),max(x),max(y))
def inside(a,b): return a[0]>=b[0]-1 and a[1]>=b[1]-1 and a[2]<=b[2]+1 and a[3]<=b[3]+1
def apart(a,b): return a[2]<b[0] or b[2]<a[0] or a[3]<b[1] or b[3]<a[1]
def squeeze(shapes,creases):
    """The two brightest lights are one. A detail keeps one light, the cloth no tiny patch of shade.
    Shapes of one style become one path where nothing drawn between them overlaps."""
    out=[]                                     # (shape, the boxes of what it holds)
    for s in shapes:
        if s.get('open') and not creases: continue
        s=dict(s); size,at=area_box(s['d']); s['light']=max(1,s['light'])
        if s['line']==0:
            under=[t for t,boxes in out if t['place']==s['place'] and any(inside(at,b) for b in boxes)]
            if under and(s['place'] not in MAIN or size<90 or under[-1]['light']==s['light']): continue
        for t,boxes in reversed(out):
            if all(t.get(k)==s.get(k) for k in('place','light','line','open')): t['d']+=s['d']; boxes.append(at); break
            if not all(apart(at,b) for b in boxes): out.append((s,[at])); break
        else: out.append((s,[at]))
    for s,_ in out: s['d']=re.sub(r'-?\d+\.\d+',lambda n:str(round(float(n[0]))),s['d'])   # whole pixels, for the 12 kB
    return [s for s,_ in out]
def view(v,draw,behind=None,creases=False): return squeeze(_p.view(v,draw,behind),creases)

GOLD=dict(wear_gold=dict(color='#F0B13C'))
HEM=LEG-.06                                        # where the plain shirt ends
LAP=dict(x=0,y=BACK,z=SEAT-LEG)
LIFT=.1                                            # sitting, a belt is worn this much higher, clear of the thighs

def pieces(build):
    """one set of shapes a build: build(w) returns front, back and sit"""
    return {k:build(w) for k,w in m.BUILDS.items()}
def parts(draws,behind=None):
    """front and back of {part: what draws it}"""
    return {v:{p:view(v,d,behind,True) for p,d in draws.items()} for v in('front','back')}

# ---- the body
def rings(w): return [(HEM,.275*w+.014+.006,.205+.014+.006),(up(.25),.265*w+.014,.2+.014),(up(.7),.34*w+.014,.21+.014),(up(.93),.29*w+.014,.17+.014),(TOP+.01,.135,.135)]
def at_height(z,w,i):
    """the shirt's half width (i 1) or half depth (i 2) at a height, a little grown"""
    r=rings(w)
    for a,b in zip(r,r[1:]):
        if z<=b[0]: return a[i]+(b[i]-a[i])*max(0,z-a[0])/(b[0]-a[0])
    return r[-1][i]
def shell(w,c,hem=HEM,flare=0):
    """the garment's cloth, from the shoulders to its hem; flare is the hem's half width below the hips"""
    low=[(hem,flare*w,.23+(HEM-hem)*.1)] if flare else []
    return loft(low+rings(w),c)
def neck(): loft([(TOP-.05,.09,.09),(TOP+.12,.085,.085,0,-.01)],'neck',.6)
def depth(z,w,flare=0,hem=HEM):
    if z>=HEM or not flare: return at_height(z,w,2)
    a,b=.23+(HEM-hem)*.1,rings(w)[0][2]; return a+(b-a)*(z-hem)/(HEM-hem)
def band(w,z0,z1,c,x0=0,x1=None,half=.03,side=-1,lw=.6,flare=0,hem=HEM,id=None,half1=None):
    """a strip lying on the garment's front (side -1) or back (1), from (x0, z0) up to (x1, z1)"""
    x1=x0 if x1 is None else x1; half1=half if half1 is None else half1
    zs=sorted({z0,z1,*(z for z in(HEM,up(.25),up(.7),up(.93)) if z0<z<z1)}); t=lambda z:(z-z0)/(z1-z0)
    loft([(z,half+(half1-half)*t(z),.014,x0+(x1-x0)*t(z),side*(depth(z,w,flare,hem)+.004)) for z in zs],c,lw,id=id)
def hoop(w,z0,z1,c,lw=.7,grow=.012,flare=0,hem=HEM):
    """a strip all the way round: a belt, a hem's trim"""
    def half(z): return at_height(z,w,1) if z>=HEM or not flare else flare*w+(rings(w)[0][1]-flare*w)*(z-hem)/(HEM-hem)
    loft([(z,half(z)+grow,depth(z,w,flare,hem)+grow) for z in(z0,z1)],c,lw)
def stud(w,x,z,r,c,id=None): box(x,-(depth(z,w)+.012),z-r,2*r,.025,2*r,m.place(c),.5,id=id)

def arm_points(s,w):
    """as model.arm, hanging"""
    z=SHOULDER-.02; a=Vector((s*.25*w,0,SHOULDER)); e,h=Vector((s*.43*w,.03,z-.36)),Vector((s*.42*w,-.1,z-.68))
    return a,a.lerp(e,.3)+Vector((s*.035,0,.03)),e,h,(h-e).normalized()
def sleeves(w,c,cuff,more=None):
    """both sleeves and their cuffs, leaving the hands in front; more(s, w) adds to each"""
    out={}
    def one(s):                                  # a function, so that each arm's drawing keeps its own points
        a,mid,e,h,d=arm_points(s,w)
        def draw():
            limb([a,mid,e,h-d*.04],[.088,.128,.113,.098],c); limb([h-d*.1,h-d*.015],[.118,.123],cuff,.6)
            if more: more(s,w)
        return draw,lambda:limb([h-d*.02,h+d*.09,h+d*.17],[.062,.08,.045],'skin',flat=.75)
    for n,s in(('armL',-1),('armR',1)): out[n]=one(s)
    return {v:{n:view(v,d,b) for n,(d,b) in out.items()} for v in('front','back')}
def together(*sets):
    return {v:{k:s for one in sets for k,s in one[v].items()} for v in('front','back')}

def seated_torso(w):
    with m.at(**LAP): m.torso(w)
def sitting_body(draw):
    """the garment's upper half, where the sitting body is"""
    def at():
        with m.at(**LAP): draw()
    def behind():
        with m.at(**LAP): neck()
    return view('front',at,behind)
def lap(w,c,hem=None,trim=None):
    """the skirt of a sitting wearer: over both thighs, and down from the knees to its hem"""
    def draw():
        i=newid(); hw=.33*w
        # the thighs, as wide as the sirwal's, the widest trousers
        for t in(-1,1): limb(sitting_leg(t,w)[0],[.152*w,.162*w,.142*w],c,id=i)
        limb([(0,BACK-.06,SEAT),(0,.03,SEAT+.01),(0,-.12 if hem else .02,SEAT)],[hw,hw,hw*.96],c,id=i,flat=.09/hw)
        if hem:
            loft([(hem,hw*1.14,.1,0,-.08),(SEAT+.04,hw*.98,.1,0,-.06)],c,id=i)
            if trim: loft([(hem-.005,hw*1.15+.008,.11,0,-.08),(hem+.06,hw*1.13+.008,.11,0,-.079)],trim,.6)
    def behind():
        seated_torso(w)
        for s in(-1,1): m.shoe(s*.2*w,0)
    return view('front',draw,behind)

# ---- the legs
def standing_leg(s,w):
    x=s*.145*w; return (x,0,LEG+.1),(x+s*.01,-.02,LEG*.55),(x+s*.04,0,.17)
def sitting_leg(s,w):
    x=s*.15*w; k=x+s*.05; return [(x,BACK,SEAT),(k,.02,SEAT+.03),(k,-.13,SEAT)],[(k,-.05,SEAT-.02),(k,-.03,.3),(k,0,.17)],k
def trousers(build,cloth):
    """build: w -> (standing(s, shoe's x), sitting(s, shoe's x))"""
    def one(w):
        stand,sit=build(w); out=dict(front={},back={},sit={})
        for n,s in(('legL',-1),('legR',1)):
            for v in('front','back'): out[v][n]=view(v,lambda:stand(s),lambda:m.shoe(standing_leg(s,w)[2][0],0))
            def behind():
                seated_torso(w); m.shoe(sitting_leg(s,w)[2],0)
            def covered():
                sit(s)
                loft([(SEAT-.11,.092*w,.146,s*.08*w,.17),(SEAT+.098,.092*w,.146,s*.08*w,.17)],cloth,id=newid())
            out['sit'][n]=view('front',covered,behind)
        return out
    return pieces(one)

# ---- the feet
def shin(s,w,sit,z):
    """the ankle, and the point of the shin at height z"""
    a,b=(sitting_leg(s,w)[1][2],sitting_leg(s,w)[1][1]) if sit else standing_leg(s,w)[:0:-1]
    a,b=Vector(a),Vector(b); top=a.lerp(b,(z-a.z)/(b.z-a.z)) if z<=b.z else b+Vector((0,0,z-b.z))
    return a,top
def footwear(draw):
    """draw(s, w, x, sit) shoes the foot standing at (x, 0)"""
    def one(w):
        out=dict(front={},back={},sit={})
        for n,s in(('legL',-1),('legR',1)):
            x=standing_leg(s,w)[2][0]
            for v in('front','back'): out[v][n]=view(v,lambda:draw(s,w,x,False))
            out['sit'][n]=view('front',lambda:draw(s,w,sitting_leg(s,w)[2],True),lambda:seated_torso(w))
        return out
    return pieces(one)
def foot(x,c,g=.012,top=.24,id=None):
    """model.shoe, grown"""
    rs=[(0,.105,.2,-.07),(.09,.11,.2,-.065),(.17,.1,.125,-.005),(.24,.1,.105,0)]
    loft([(min(z,top),w+g,d+g,x,y) for z,w,d,y in rs if z<=top+.07],c,id=id)
