"""A small iron stove, its fire showing, the brass coffee pot warming on top."""
from toon import at,box,plate,rect,lathe,tube,ball
from _models import GOLD

IRON='#5B504A'

def piece(state=None):
    for x in(-.26,.26):
        for y in(-.26,.26): box(x,y,0,.1,.1,.17,'#3B302B')
    box(0,0,.17,.68,.68,.72,IRON); box(0,0,.89,.8,.8,.09,IRON)
    plate(0,-.355,.32,rect(0,0,.46,.42),[],.04,'#3B302B',.8); plate(0,-.38,.38,rect(0,0,.32,.3),[],.02,'#F08A3C',.7,.5)
    plate(0,-.395,.38,[(-.12,0),(.12,0),(.1,.12),(.05,.07),(.0,.23),(-.06,.1),(-.11,.15)],[],.01,'#FFD95E',0,1.2)
    ball(.195,-.4,.53,.03,GOLD,lw=.6)
    for z in(.34,.46,.58): box(.35,0,z,.02,.4,.05,'#3B302B',.5)
    with at(0,.02,.98,rz=45,k=.92):
        lathe(0,0,0,[(.2,0),(.24,.1),(.13,.3),(.11,.36),(.17,.46),(.04,.6)],GOLD,18,lw=.8); ball(0,0,.63,.045,GOLD,lw=.6)
        tube([(.13,0,.3),(.27,0,.38),(.38,0,.52)],.055,GOLD,.03,lw=.7); tube([(-.14,0,.42),(-.33,0,.42),(-.36,0,.26),(-.2,0,.12)],.03,GOLD,lw=.7)
