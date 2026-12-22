"""python3 figs.py <folder>: each person of sample 1, alone, as <name>.svg; the feet stand at (200,500) of a 760x580 box, 1 = 1"""
import sys,kit
from long import CAST
kit.B[0]=1.35
for n,f in CAST.items(): open(f'{sys.argv[1]}/{n}.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 580">{f().at(200,500)}</svg>')
kit.B[0]=1.6; open(f'{sys.argv[1]}/nour-walk.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-75 -472 215 482" width="215" height="482">{CAST["nour"]().at(0,0,1,False)}</svg>') # for the landing page's trail
