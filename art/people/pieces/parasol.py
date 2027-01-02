"""The tasseled parasol: red and white over a teal and gold valance, held up in the hand on the viewer's right.
`pose` names the arm this draws itself, in the sleeve of whatever is worn (figure.ts)."""
import math, model as m, _headback as hb
PLACES=dict(shirt=dict(color='#F6E6C4'),cuff=dict(color='#D4C6A9'),skin=dict(of='skin'),para_pole=dict(color='#8A5A30'),
    para_red=dict(color='#D0443A'),para_white=dict(color='#F8ECD2'),para_teal=dict(color='#2A8C96'),para_gold=dict(color='#F0B13C'))
R,TOP=.74,3.76                                # the canopy's half width and its peak: clear of the head
def pose(w):
    e,h=m.Vector((.52*w,-.08,m.SHOULDER-.26)),m.Vector((.62*w,-.26,m.SHOULDER))
    return e,h,(h-e).normalized()
def arm(w):
    a=m.Vector((.25*w,0,m.SHOULDER)); e,h,d=pose(w)
    m.limb([a,a.lerp(e,.3)+m.Vector((.035,0,.03)),e,h-d*.04],[.085,.125,.11,.095],'shirt')
    m.limb([h-d*.1,h-d*.015],[.115,.12],'cuff',.6); m.limb([h-d*.02,h+d*.09,h+d*.17],[.07,.09,.055],'skin',.8,flat=.8)
def held(w):
    """where the pole stands: through the hand"""
    e,h,d=pose(w); p=h+d*.08; return p.x,p.y-.05
def pole(w):
    x,y=held(w); m.limb([(x,y,.9),(x,y,TOP-.1)],[.032,.032],'para_pole',.7)
def canopy(w):
    x,y=held(w); k=R/.98
    def at(a,r,down): return (x+R*r*math.cos(a),y+R*r*math.sin(a),TOP-down*k)
    def face(pts,c,lw=.6): m.toon.add(pts,[tuple(range(len(pts)))],m.place(c),lw)
    for i in range(10):
        a,b=math.radians(36*i),math.radians(36*(i+1)); c=('para_red','para_white')[i%2]; t=('para_gold','para_teal')[i%2]
        face([at(a,1,.42),at(b,1,.42),at(b,.55,.12),at(a,.55,.12)],c); face([at(a,.55,.12),at(b,.55,.12),(x,y,TOP)],c)
        face([at(a,1,.6),at((a+b)/2,1.02,.68),at(b,1,.6),at(b,1,.42),at(a,1,.42)],t)
        p=at(a,1.02,.62); m.limb([p,(p[0],p[1],p[2]-.15)],[.014,.036],'para_gold',.5)
    m.limb([(x,y,TOP-.02),(x,y,TOP+.1)],[.055,.055],'para_gold',.6,ch=.3)
def flat(shapes):
    """one light a color and no patches of shade: fewer shapes, for a full outfit's limit"""
    return hb.small([dict(s,light=1) for s in shapes if s['line']])
def make(w):
    v=lambda side,draw:flat(hb.view(side,lambda:draw(w)))
    return dict(front=dict(under=v('front',pole),armR=v('front',arm),top=v('front',canopy)),
                back=dict(far=v('back',pole),armR=v('back',arm),top=v('back',canopy)))
def piece(): return dict(hb.builds(make),pose=['armR'])
