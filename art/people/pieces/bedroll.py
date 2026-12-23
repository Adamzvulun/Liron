"""Bedroll: a rolled red blanket across the shoulders, tied with pale cords."""
import model as m, _headback as hb
PLACES=dict(bedrollWool=dict(color='#B04A30'),bedrollInner=dict(color='#D9785A'),bedrollCord=dict(color='#F2D49A'))
def make(w):
    y,z,e=.34,1.54,.62*w
    def roll():
        m.limb([(-e,y,z),(-e+.04,y,z),(e-.04,y,z),(e,y,z)],[.13,.165,.165,.13],'bedrollWool',ch=.3)
        for s in(-1,1):
            for k,r in((1.004,.09),(1.008,.045)): m.limb([(s*e*.99,y,z),(s*(e*k+.004),y,z)],[r,r],'bedrollInner' if r>.05 else 'bedrollWool',.8,ch=.3)
        for x in(-.72,0,.72): m.limb([(x*e-.022,y,z),(x*e+.022,y,z)],[.178,.178],'bedrollCord',.6,ch=.3)
    def straps():
        for s in(-1,1): hb.ribbon([(s*.27*w,.1,1.7),(s*.26*w,-.17,1.62),(s*.21*w,-.235,1.34),(s*.27*w,-.22,1.08)],.026,'bedrollCord')
    return dict(front=dict(far=hb.view('front',roll),over=hb.view('front',straps,hb.trunk(w))),back=dict(over=hb.view('back',roll)))
def piece(): return hb.builds(make)
