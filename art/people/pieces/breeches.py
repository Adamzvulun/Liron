"""Rider's breeches: tan, full at the thigh, close below, a dark leather strap under the knee."""
from _cloth import *

PLACES=dict(breeches_tan=dict(color='#B98F5C'),breeches_strap=dict(color='#5A3418'))

def piece():
    def build(w):
        def stand(s):
            a,k,f=map(Vector,standing_leg(s,w))
            limb([a,a.lerp(k,.55)+Vector((s*.02,0,0)),k,f],[.146*w,.168*w,.12*w,.108],'breeches_tan')
            limb([k.lerp(f,.18),k.lerp(f,.42)],[.13*w,.127*w],'breeches_strap',.7)
        def sit(s):
            thigh,low,_=sitting_leg(s,w); i=newid()
            limb(thigh,[.15*w,.15*w,.118*w],'breeches_tan',id=i); limb(low,[.12*w,.112*w,.108],'breeches_tan',id=i)
            a,b=Vector(low[0]),Vector(low[1]); limb([a.lerp(b,.55),a.lerp(b,.95)],[.128*w,.124*w],'breeches_strap',.7)
        return stand,sit
    return trousers(build,'breeches_tan')
