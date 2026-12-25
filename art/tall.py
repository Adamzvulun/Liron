"""the square seen from further back (#1472): what its pictures cover, one for a phone held upright and one for wide screens,
and how they are colored so that the 1920 x 1080 stage looks as Adam approved it. The town itself is scene.py's"""
import math, types
import numpy as np
from PIL import Image, ImageDraw
import ink

BOX=(0,-1250,1920,3200); SIZE=(1440,2400)   # what of the stage it covers, and its own pixels
WIDE=(-320,-480,2560,1800)                  # the same for wide screens: a pixel of its larger file to a stage pixel
HORIZON=-600                                # where the ground ends and the sky begins

def scale(box=BOX,size=SIZE): return 2*size[0]/box[2]   # the render's pixels to one stage pixel

def tall_picture(exr,box=BOX,size=SIZE,times=1):
    """`times` 2 keeps every pixel of the render, for what is cut out of it and enlarged"""
    x0,y0,w,h=box; k=scale(box,size); size=[v*times for v in size]
    class Rows:
        """ink.py's haze, thin far lines and dark corners go by the share of the picture: count that on the stage's
        1920 x 1080, and past its edges go on as at the edge"""
        def __getitem__(s,at):
            yy,xx=np.mgrid[at]; H,W=yy.shape; return np.stack([np.clip((y0+yy/H*h)/1080,0,1)*H,np.clip((x0+xx/W*w)/1920,0,1)*W])
    try: ink.np=types.SimpleNamespace(**{**vars(np),'mgrid':Rows()}); img=ink.picture(exr,False,k)
    finally: ink.np=np
    img=np.asarray(img.resize(size,Image.LANCZOS),'f')/255; y=y0+(np.arange(size[1])+.5)*h/size[1]
    # further off the evening air takes over; at the foot, nearer than the square, it is a little darker
    air=(np.clip(-y/-HORIZON,0,1)**1.2*.62)[:,None,None]; near=(1-.14*np.clip((y-1350)/600,0,1))[:,None,None]
    img[...,:3]=(img[...,:3]*(1-air)+ink.h2('#FBD9A2')*air)*near
    out=sky(box,size); out.alpha_composite(Image.fromarray((np.clip(img,0,1)*255+.5).astype('uint8'),'RGBA')); return out

def sky(box,size):
    """a warm evening in flat bands, as over the roof (corner/roof.py): no blue"""
    k=size[0]/box[2]*3; img=Image.new('RGB',(size[0]*3,size[1]*3),'#E59A72'); d=ImageDraw.Draw(img)
    P=lambda x,y:((x-box[0])*k,(y-box[1])*k)
    def band(y,wave,color,phase,s=1):
        d.polygon([P(x,y+wave*math.sin(x/(260*s)+phase)+wave*.4*math.sin(x/(97*s)+phase*2)) for x in range(box[0]-20,box[0]+box[2]+40,10)]+[P(box[0]+box[2]+40,HORIZON+60),P(box[0]-20,HORIZON+60)],fill=color)
    for b in((-1130,16,'#EBAA7A',.7),(-1000,18,'#F1BB86',3.4),(-880,15,'#F6CB94',5.0),(-775,11,'#FADBA8',1.9),(-700,7,'#FCE7BF',4.1)): band(*b)
    def cloud(x,y,w,color,line):
        parts=[(x-w*.5,y-7,x+w*.5,y+12),(x-w*.28,y-24,x+w*.04,y+8),(x-w*.06,y-17,x+w*.3,y+8)]
        for grow,c in((1.5*k,line),(0,color)):
            for a,b,e,f in parts: (l,t),(r,m)=P(a,b),P(e,f); d.ellipse((l-grow,t-grow,r+grow,m+grow),fill=c)
    for x,y,w in((330,-1185,230),(1180,-1160,170),(1640,-1090,260),(760,-1050,240),(180,-985,190),(1330,-960,210),(1770,-890,170),(520,-880,210),(1010,-835,160),(250,-790,130),(1500,-790,150)):
        cloud(x,y,w,'#FFF0D0' if y>-1000 else '#FBDDB2','#C08A62')
    # hills behind the last houses, so the ground doesn't end in a line
    band(-655,20,'#EFCB97',1.2,1.1); band(-622,13,'#E8C08B',3.9,.8)
    return img.resize(size,Image.LANCZOS).convert('RGBA')
