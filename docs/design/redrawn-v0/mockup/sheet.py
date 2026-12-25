import sys; from people import *; import people
def S():
    c=Cam(p=18,ortho=11.3)
    add([(-40,-20,0),(40,-20,0),(40,60,0),(-40,60,0)],[(0,1,2,3)],'#E2BF88',-1)
    for i,o in enumerate([YOU,NOUR]+FOLK):
        with at(-3.35+(i%5)*1.68,(1.0,-8.4)[i//5],0,(12,-12)[i%2],1): folk(o,BUILD['cut'])
    return c,(-.62,-.5,.62)
import os; os.makedirs('out',exist_ok=True)
c,sv=S(); print(len(F)); c.shoot('out/S.exr',sv,int(sys.argv[1]))
