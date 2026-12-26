"""What several pieces of furniture use. Toon units: a square of the floor is U across."""
import math
from toon import plate,R

U=.87
WOOD,DARK,PALE,GOLD,TEAL,RED,CREAM='#A86E3C','#6E4326','#C98A4C','#F0B13C','#2A8C96','#C8453A','#FBEFD2'
IRON='#3B2A20'

def disc(x,y,z,r,d,c,lw=1): plate(x,y,0,[(r*math.cos(R(a)),z+r*math.sin(R(a))) for a in range(0,360,12)],[],d,c,lw)
