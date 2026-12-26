"""Embroidered kufi: a round white cap on the crown, with a green and gold band."""
import math, model as m, _headback as hb
PLACES=dict(kufiCloth=dict(color='#F4EAD2'),kufiBand=dict(color='#3E7A4A'),kufiStitch=dict(color='#FFD36B'))
def draw():
    m.loft([(.56,.325,.315,0,.015),(.71,.3,.3,0,.02),(.82,.21,.22,0,.045),(.87,.05,.06,0,.06)],'kufiCloth')
    m.loft([(.575,.337,.328,0,.015),(.665,.322,.318,0,.017)],'kufiBand',.8)
    stitches=m.newid()
    for a in range(16):
        x,y=.334*math.sin(a*math.pi/8),-.325*math.cos(a*math.pi/8)+.016
        if abs(x)+abs(y)<.45: m.box(x,y,.6,.05,.05,.045,m.place('kufiStitch'),0,id=stitches)
    for x in(-.07,.07): m.box(x,-.33,.595,.05,.02,.045,m.place('kufiStitch'),0,id=stitches)
def piece(): return hb.hat(draw)
