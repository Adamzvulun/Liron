"""sheet.py <out.jpg> <title> <shown width> <per row> <shot.png=caption> ...: one contact sheet, under 1 MB. Needs only Pillow."""
import os, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
out,title,w,n,*shots=sys.argv[1:]; w,n=int(w),int(n); K=2; G=24*K
fonts=Path(__file__).resolve().parents[4]/'node_modules/@fontsource'
def font(size,name='alegreya-sans/files/alegreya-sans-latin-700-normal.woff'): return ImageFont.truetype(str(fonts/name),size*K)
cells=[]
for s in shots:
    f,_,cap=s.partition('='); im=Image.open(f).convert('RGB'); cells.append((im.resize((w*K,round(im.height*w*K/im.width)),Image.LANCZOS),cap))
rows=[cells[i:i+n] for i in range(0,len(cells),n)]; top=70*K; capt=34*K
W=G+max(len(r) for r in rows)*(w*K+G); H=top+sum(max(c[0].height for c in r)+capt+G for r in rows)
im=Image.new('RGB',(W,H),'#1b0f08'); d=ImageDraw.Draw(im); d.text((G,18*K),title,'#f9e9c4',font(30)); y=top
for r in rows:
    for i,(c,cap) in enumerate(r): x=G+i*(w*K+G); d.text((x,y),cap,'#e3cfa8',font(17)); im.paste(c,(x,y+capt))
    y+=max(c[0].height for c in r)+capt+G
k=1
while True:
    j=im if k==1 else im.resize((round(W*k),round(H*k)),Image.LANCZOS)
    for q in(86,80,74,68):
        j.save(out,quality=q,optimize=True,progressive=True)
        if os.path.getsize(out)<950000: print(out,j.size,q,os.path.getsize(out)//1000,'KB'); sys.exit()
    k-=.1
