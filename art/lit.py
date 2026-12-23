"""what lights up, cut out: a layer to fade in over the picture, which is already drawn lit"""
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from ink import load, blur, h2

def lit(exr,faces,u):
    """faces: each place's face ids. u: the render's pixels to one stage pixel.
    Returns {place: (RGBA image at the stage's size, its box in stage pixels)}"""
    d=load(exr)['d']; ids=np.round(d[...,0]*1000).astype(int); out={}
    for name,mine in faces.items():
        glows=(d[...,2]>0)&np.isin(ids,mine)
        if not glows.any(): continue
        near=nd.binary_dilation(glows,iterations=2).astype('f'); halo=np.clip(blur(near,10*u)*2.2,0,1)
        color=np.where(glows[...,None],h2('#FFF2BE'),h2('#FFB43C'))
        alpha=np.where(glows,.65,halo*.6)
        img=Image.fromarray((np.clip(np.dstack([color,alpha]),0,1)*255+.5).astype('uint8'),'RGBA')
        img=img.resize((round(img.width/u),round(img.height/u)),Image.LANCZOS)
        x0,y0,x1,y1=img.getchannel('A').point(lambda a:255 if a>2 else 0).getbbox()
        out[name]=(img.crop((x0,y0,x1,y1)),dict(x=x0,y=y0,width=x1-x0,height=y1-y0))
    return out
