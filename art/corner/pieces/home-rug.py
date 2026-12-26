"""The woven rug, as in the approved picture (art/rooms.py): two borders, diamonds and a fringe."""
from toon import add,box
from _models import GOLD,CREAM

def piece(state=None):
    rx,ry=1.56,1.25; red='#A8382E'
    for k,c,z in((1,red,0),(.9,GOLD,.01),(.84,red,.02),(.62,'#2A6E78',.03)): box(0,0,z,2*(rx-(1-k)*ry),2*ry*k,.012,c,.8)
    for x in(-.62,0,.62):
        for r,h,c,z,lw in((.27,.42,GOLD,.05,.7),(.13,.2,red,.055,.5)): add([(x-r,0,z),(x,-h,z),(x+r,0,z),(x,h,z)],[(0,1,2,3)],c,lw)
    for s in(-1,1):
        for i in range(11): box(s*(rx+.085),-ry+ry*2*(i+.5)/11,0,.17,.035,.01,CREAM,.35)
