"""Oud: the round-bellied lute slung on the back, its neck rising over one shoulder."""
import model as m, _headback as hb
PLACES=dict(oudWood=dict(color='#B06C32'),oudBowl=dict(color='#8A5028'),oudNeck=dict(color='#6E4220'),oudHole=dict(color='#3A2010'),oudString=dict(color='#F2D49A'))
def make(w):
    # along its length: from the body's foot to the neck's head
    A,B=m.Vector((-.42*w,.4,.6)),m.Vector((-.66*w,.34,2.06)); u=(B-A).normalized(); s=m.Vector((u.z,0,-u.x)).normalized()
    at=lambda t,side=0,out=0: tuple(A+u*t+s*side+m.Vector((0,out,0)))
    def pear(rs,out,thick,c,lw):
        v=[]
        for d in(out,out+thick):
            v+=[at(t,x,d) for t,x in rs]+[at(t,-x,d) for t,x in rs[::-1]]
        n=len(rs)*2; faces=[tuple(range(n))[::-1],tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
        # the outline runs one way or the other with the side it is seen from: make every face point outward
        mid=sum((m.Vector(p) for p in v),m.Vector())/len(v)
        def out_of(f):
            p=[m.Vector(v[k]) for k in f]; nrm=sum(((p[i]-p[0]).cross(p[i+1]-p[0]) for i in range(1,len(p)-1)),m.Vector())
            return f if nrm.dot(sum(p,m.Vector())/len(p)-mid)>0 else f[::-1]
        m.add(v,[out_of(f) for f in faces],m.place(c),lw)
    BODY=((0,.09),(.09,.23),(.25,.3),(.44,.27),(.6,.16),(.72,.06))
    def draw():
        pear(BODY,-.08,.12,'oudBowl',1)
        pear([(t*.94+.02,x*.86) for t,x in BODY],.045,.025,'oudWood',.7)
        m.limb([at(.3,0,.075),at(.3,0,.085)],[.085,.085],'oudHole',.6,ch=.3)
        m.limb([at(.55,0,.08),at(1.36,0,.06)],[.05,.04],'oudNeck',.8,flat=.6)
        m.limb([at(1.32,0,.04),at(1.45,-.03,0),at(1.55,-.09,-.06)],[.06,.05,.035],'oudBowl',.8,flat=.6)
        strings=m.newid()
        for x in(-.02,.025): m.limb([at(.13,x,.095),at(1.34,x*.6,.095)],[.006,.006],'oudString',0,id=strings)
        m.limb([at(.13,-.07,.09),at(.13,.07,.09)],[.018,.018],'oudHole',.4)
    def strap(): hb.ribbon([(-.26*w,.0,1.7),(-.2*w,-.19,1.62),(.06*w,-.24,1.36),(.3*w,-.2,1.04)],.028,'oudNeck')
    return dict(front=dict(far=hb.view('front',draw),over=hb.view('front',strap,hb.trunk(w))),back=dict(over=hb.view('back',draw)))
def piece(): return hb.builds(make)
