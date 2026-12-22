"""python3 sheet.py <square without people.png>: a close-up, a square and a portrait for each kind"""
import sys,importlib,base64
import kit
NAMES=dict(long='1. Long lines',big='2. Big shapes',sharp='3. Sharp and moving'); XS=dict(long=(1.72,185,310),big=(1.62,190,306),sharp=(1.62,225,300)); SQ=dict(long=(.335,.31),big=(.40,.37),sharp=(.345,.32))
SPOT=dict(you=(1010,858,1),nour=(1150,822,-1),basma=(778,790,1),omar=(700,930,1),lina=(1258,792,-1),sam=(1290,975,-1))
FACE=dict(long=(4,-375,118),big=(2,-250,150),sharp=(4,-350,125))
def svg(body,w,h): return f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{body}</svg>'
bg=base64.b64encode(open(sys.argv[1],'rb').read()).decode()
for m in NAMES:
    C=importlib.import_module(m).CAST; k,x0,dx=XS[m]; kit.B[0]=1
    b=f'<rect width="1920" height="1080" fill="#ECC98F"/><text x="60" y="120" font-family="sans-serif" font-weight="700" font-size="64" fill="{kit.INK}">{NAMES[m]}</text>'+''.join(C[n](1 if i%2==0 or n=='sam' else -1).at(x0+i*dx,1000,k) for i,n in enumerate(C)); open(f'{m}.svg','w').write(svg(b,1920,1080))
    x,y,r=FACE[m]; q=96/r*2/1.15; open(f'{m}-face.svg','w').write(svg('<rect width="192" height="192" fill="#F3DDAE"/>'+C['you']().at(96-x*q*.6,96-y*q*.6,q*.6,False),192,192))
    kit.B[0]=1.7; o=''.join(C[n](f).at(X,Y,SQ[m][0 if n=='you' else 1]) for n,(X,Y,f) in sorted(SPOT.items(),key=lambda t:t[1][1])); open(f'{m}-square.svg','w').write(svg(f'<image width="1920" height="1080" xlink:href="data:image/png;base64,{bg}"/>'+o,1920,1080))
