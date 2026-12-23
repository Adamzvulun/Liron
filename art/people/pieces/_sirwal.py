"""The cut the two sirwal share: baggy, gathered at the ankle."""
from _cloth import *

def sirwal(cloth,cuff,gold=None):
    def build(w):
        def stripe(pts,ws,s):
            i=newid()
            for side in(-1,1):
                for p,q,v,r in zip(pts,pts[1:],ws,ws[1:]):
                    P,Q=Vector(p),Vector(q)
                    for t in(.15,.5,.85):
                        c=P.lerp(Q,t); o=(v+(r-v)*t)*.84; box(c.x+s*o,c.y+side*o,c.z-.018,.036,.03,.036,m.place(gold),0,id=i)
        def stand(s):
            a,k,f=map(Vector,standing_leg(s,w)); low=k.lerp(f,.55); gather=k.lerp(f,.9)
            pts,ws=[a,a.lerp(k,.6),low,gather],[.145*w,.17*w,.178*w,.108]
            limb(pts,ws,cloth); limb([f.lerp(k,.22),f-Vector((0,0,.01))],[.122,.116],cuff,.7)
            if gold: stripe(pts[:3],ws[:3],s)
        def sit(s):
            thigh,low,_=sitting_leg(s,w); i=newid(); a,b=Vector(low[1]),Vector(low[2])
            limb(thigh,[.15*w,.16*w,.14*w],cloth,id=i); limb([low[0],low[1],a.lerp(b,.6)],[.14*w,.155*w,.108],cloth,id=i)
            limb([a.lerp(b,.55),b],[.122,.116],cuff,.7)
            if gold: stripe(thigh,[.15*w,.16*w,.14*w],s)
            return i                                  # no line round the seat, or it shows as a tab between the thighs
        return stand,sit
    return trousers(build,cloth)
