"""The people: cut, angular shapes with their own silhouettes. No balls."""
import sys,os; sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../../../art'))   # the drawing scripts
from places import *
def ring(hw,hd,ch):
    e=ch*min(hw,hd)*2; return [(hw,-hd+e),(hw,hd-e),(hw-e,hd),(-hw+e,hd),(-hw,hd-e),(-hw,-hd+e),(-hw+e,-hd),(hw-e,-hd)]
def loft(rs,c,ch=.24,lw=1,id=None,smooth=False):
    """rs: rings (z, half width, half depth, x, y) from the bottom up"""
    v=[]; 
    for r in rs:
        z,w,d=r[:3]; x,y=(tuple(r[3:])+(0,0))[:2]; v+=[(a+x,b+y,z) for a,b in ring(w,d,ch)]
    n=len(rs); f=[(8*k+i,8*k+(i+1)%8,8*k+8+(i+1)%8,8*k+8+i) for k in range(n-1) for i in range(8)]
    add(v,f+[tuple(range(8))[::-1],tuple(range(8*n-8,8*n))],c,lw,id=id,smooth=smooth)
def limb(pts,ws,c,ch=.24,lw=1,id=None,flat=1):
    """a bent limb through pts, half widths ws"""
    P=[Vector(p) for p in pts]; v=[]
    for i,p in enumerate(P):
        t=((P[min(i+1,len(P)-1)]-P[max(i-1,0)])).normalized(); s=Vector((0,1,0)) if abs(t.y)<.9 else Vector((0,0,1)); a=s.cross(t).normalized(); b=t.cross(a); w=ws[i]
        v+=[tuple(p+a*x+b*y) for x,y in ring(w,w*flat,ch)]
    n=len(P); f=[(8*k+i,8*k+(i+1)%8,8*k+8+(i+1)%8,8*k+8+i) for k in range(n-1) for i in range(8)]
    add(v,f+[tuple(range(8))[::-1],tuple(range(8*n-8,8*n))],c,lw,id=id)
def wedge(p,c,lw=1,id=None):
    """a solid from 4 points"""
    a=[Vector(q) for q in p]; m=sum(a,Vector())/4; F_=[]
    for t in((0,1,2),(0,1,3),(0,2,3),(1,2,3)):
        n=(a[t[1]]-a[t[0]]).cross(a[t[2]]-a[t[0]]); F_.append(t if n.dot(a[t[0]]-m)>0 else t[::-1])
    add([tuple(q) for q in a],F_,c,lw,id=id)
def head(k,o,ch):
    skin=o['skin']; hair=o['hair']; h=newid(); j=o.get('jaw',1)
    loft([(0,.12*j,.13,0,-.05),(.13,.215*j,.215,0,-.015),(.34,.255,.25),(.52,.245,.25,0,.01),(.66,.16,.17,0,.02)],skin,ch,.93,id=h,smooth=True)
    for s in(-1,1): loft([(.21,.02,.03,s*.25,.02),(.27,.035,.05,s*.268,.02),(.36,.04,.06,s*.275,.03),(.4,.02,.03,s*.265,.03)],skin,ch,.7)
    n=o.get('nose',1); wedge([(0,-.245,.41),(.0,-.25-.115*n,.245),(.065*n,-.235,.225),(-.065*n,-.235,.225)],tint(skin,.8),0)
    age=o.get('old')
    for s in(-1,1):
        plate(s*.115,-.262,0,[(-.03,.285),(.026,.285),(.034,.37),(.01,.395),(-.026,.385)],[],.03,'#22140E',0)
        b=tint(hair,.8); limb([(s*.07,-.275,.452),(s*.13,-.275,.468),(s*.195,-.24,.44)],[.014,.017,.008],b,lw=0)
        if age: limb([(s*.09,-.262,.265),(s*.17,-.245,.25)],[.007,.005],tint(skin,.62),lw=0)
    sm=o.get('smile',.02); limb([(-.075,-.235,.165+sm*.4),(-.02,-.25,.138),(.035,-.25,.138),(.09,-.23,.165+sm)],[.007,.012,.012,.007],'#5A2418',lw=0)
    st=o.get('hairdo','swept'); H=newid(); S=lambda a,b,w,w2=.012,l=1: limb([a,tuple((x+y)/2+(0,0,.03)[i] for i,(x,y) in enumerate(zip(a,b))),b],[w,w*.75,w2],hair,ch,l,H)
    cap=lambda z=.44,g=.03: loft([(z-.02,.25+g,.17,0,.12),(z+.08,.26+g,.26,0,.03),(.62,.22+g,.23,0,.03),(.71,.12,.14,0,.04)],hair,ch,id=H)
    if st!='none':
        loft([(.12,.15,.08,0,.19),(.3,.25,.13,0,.16),(.5,.27,.16,0,.13)],hair,ch,id=H); cap()
    if o.get('hat') : st='none'
    if st=='swept':
        for a,b,w in(((-.16,-.2,.6),(.12,-.33,.49),.1),((.02,-.2,.63),(.31,-.26,.5),.1),((-.18,-.1,.6),(-.31,-.2,.4),.075),((.0,.0,.68),(.26,-.06,.83),.085),((-.1,.05,.68),(.06,.0,.86),.07),((.2,.05,.62),(.36,.06,.6),.07)): S(a,b,w)
    if st=='bun':
        for a,b,w in(((-.02,-.18,.66),(-.27,-.2,.42),.085),((.02,-.18,.66),(.28,-.2,.40),.085)): S(a,b,w)
        loft([(.66,.08,.08,.03,.1),(.74,.14,.12,.04,.12),(.86,.11,.1,.07,.12),(.92,.03,.04,.12,.12)],hair,.16); limb([(-.1,.0,.72),(.05,-.02,.74),(.17,.04,.78)],[.02,.035,.02],tint(hair,.8),lw=.6)
    if st=='crop':
        for a,b,w in(((-.2,-.16,.62),(-.05,-.29,.56),.075),((.0,-.18,.63),(.12,-.29,.56),.075),((.15,-.15,.62),(.27,-.2,.5),.065)): S(a,b,w)
    if st=='braid':
        S((0,-.18,.66),(-.27,-.2,.4),.09); S((0,-.18,.66),(.26,-.22,.45),.08)
        for i in range(4): limb([(.24+.02*i,-.06-.03*i,.2-.15*i),(.27+.02*i,-.09-.03*i,.05-.15*i)],[.085-.01*i,.05],hair,ch,.8)
    if st=='curls':
        for a,b,c_,w in((-.24,-.1,.5,.13),(-.13,-.21,.6,.12),(.04,-.22,.62,.12),(.2,-.14,.56,.13),(-.28,.05,.36,.12),(.28,.05,.38,.12),(-.12,.0,.74,.13),(.1,.02,.74,.13),(0,.18,.68,.14)): loft([(c_-w*.8,w*.7,w*.7,a,b),(c_,w,w,a,b),(c_+w*.8,w*.6,w*.6,a,b)],hair,ch,.8,H)
    t=o.get('hat'); c=o.get('hatc','#8A5A30')
    if t=='brim':
        with at(0,.02,.52,0,1,-5,-7): loft([(0,.5,.46),(.045,.52,.48),(.07,.26,.26)],c,.3); loft([(.05,.27,.27),(.27,.21,.2),(.3,.1,.17)],c,.26); loft([(.06,.278,.278),(.13,.262,.262)],tint(c,.6),.26,.6)
    if t=='cap': loft([(.46,.29,.28,0,.02),(.6,.31,.3,0,.02),(.72,.2,.2,.04,.04)],c,ch); wedge([(-.24,-.24,.49),(.24,-.24,.49),(0,-.46,.46),(0,-.24,.55)],tint(c,.82))
    if t=='wrap':
        loft([(.43,.285,.275,0,.01),(.56,.33,.31,0,.03),(.7,.27,.26,0,.05),(.78,.12,.12,0,.05)],c,ch); limb([(-.28,-.18,.47),(.02,-.3,.6),(.28,-.16,.66)],[.05,.06,.05],tint(c,1.1),lw=.7); limb([(.27,.12,.5),(.38,.14,.3),(.36,.12,.08)],[.06,.075,.05],c,flat=.5)
    if t=='hood': loft([(-.12,.36,.3,0,.08),(.2,.34,.24,0,.13),(.5,.33,.26,0,.1),(.7,.23,.24,0,.08),(.82,.06,.1,0,.18)],c,ch)
def folk(o,B):
    """o: who; B: the build (leg length, width, head size, chamfer)"""
    L,WD,HD,ch=B['leg']*o.get('tall',1),B['w']*o.get('wide',1),B['head'],B['ch']; top=L+.86*B.get('torso',1); T=lambda t:L-.1+(top-L+.1)*t
    coat=o['coat']; dk=tint(coat,.74); tr=o.get('trim','#F0B13C'); leg=o.get('legs','#4A4560'); boot=o.get('boot','#5A3520'); kind=o.get('wear','coat'); lean=o.get('lean',0)
    st=o.get('step',.09)
    if kind!='robe':
        for s in(-1,1):
            x=s*.145*WD; fx=x+s*.04; fy=-st*s*o.get('side',1)
            limb([(x,0,L+.1),(x+s*.01,fy*.4-.02,L*.55),(fx,fy,.2)],[.135*WD,.115*WD,.09],leg,ch)
            loft([(0,.105,.2,fx,fy-.07),(.09,.11,.2,fx,fy-.065),(.17,.1,.125,fx,fy-.005),(.38,.125,.13,fx,fy)],boot,ch); loft([(.33,.145,.15,fx,fy),(.42,.155,.16,fx,fy)],tint(boot,1.35),ch,.7)
    i=newid(); w=WD
    if kind=='robe':
        loft([(.02,.44*w,.34),(.1,.45*w,.34),(L*.7,.34*w,.27),(T(.3),.25*w,.2,lean*.3),(T(.72),.31*w,.21,lean*.7),(T(.93),.28*w,.18,lean),(top,.12,.12,lean)],coat,ch,id=i); loft([(.03,.452*w,.35),(.14,.445*w,.348)],tr,ch,.6)
        for s in(-1,1): wedge([(s*.04,-.36,.1),(s*.2*w,-.35,.1),(s*.09,-.28,L*.75),(s*.12,-.2,.4)],dk,.5)
        for s in(-1,1): loft([(0,.09,.13,s*.17,-.3),(.09,.08,.1,s*.17,-.28)],boot,ch,.7)
    elif kind=='coat':
        z0=L*.62; loft([(z0,.37*w,.27),(L+.06,.29*w,.21),(T(.25),.255*w,.19,lean*.3),(T(.7),.345*w,.215,lean*.7),(T(.93),.30*w,.18,lean),(top,.12,.12,lean)],coat,ch,id=i)
        loft([(z0-.01,.38*w,.28),(z0+.07,.375*w,.275)],tr,ch,.6); wedge([(-.07,-.285,z0-.03),(.09,-.285,z0-.03),(.0,-.21,L+.06),(.01,-.15,z0+.1)],tint(leg,.8),.6)
        add([(-.14,-.225,T(.92)),(.14,-.225,T(.92)),(.03,-.235,T(.45))],[(1,0,2)],o.get('shirt','#F6E6C4'),.7)
    elif kind=='vest':
        sh=o.get('shirt','#F6E6C4'); loft([(L-.06,.27*w,.2),(T(.25),.265*w,.2,lean*.3),(T(.7),.34*w,.21,lean*.7),(T(.93),.29*w,.17,lean),(top,.12,.12,lean)],sh,ch,id=i)
        for s in(-1,1): loft([(L-.1,.13*w,.225,s*.165*w,0),(T(.7),.15*w,.235,s*.205*w+lean*.7,0),(T(.95),.09*w,.19,s*.2*w+lean,0)],coat,ch)
    zb=T(.22)
    loft([(zb,.272*w,.205,lean*.3),(zb+.1,.268*w,.203,lean*.35)],o.get('belt','#6B3F22'),ch,.7)
    if kind!='robe': box(lean*.3,-.215,zb-.01,.12,.05,.12,tr,.6)
    if o.get('sash'): limb([(.1,-.23,zb+.05),(.16,-.29,zb-.25),(.13,-.3,zb-.5)],[.06,.075,.05],o['sash'],flat=.4)
    # arms: a pose each, never two sausages at the sides
    shz=T(.84); pose=o.get('pose',('hang','strap')); sl=o.get('sleeve',coat if kind!='vest' else o.get('shirt','#F6E6C4'))
    for s,p in zip((-1,1),pose):
        a=(s*.25*w+lean*.85,0,shz+.02)
        el,hd={'hang':((s*(.43*w),.03,shz-.36),(s*(.42*w),-.1,shz-.68)),'strap':((s*.5*w,.0,shz-.32),(s*.2*w,-.31,shz-.16)),'hip':((s*.62*w,.06,shz-.3),(s*.31*w,-.14,shz-.52)),'pole':((s*.52*w,-.08,shz-.26),(s*.68*w,-.22,shz+.06)),'wave':((s*.58*w,-.03,shz-.14),(s*.66*w,-.12,shz+.32)),'cross':((s*.47*w,-.06,shz-.34),(-s*.06,-.32,shz-.3)),'back':((s*.45*w,.1,shz-.34),(s*.16*w,.27,shz-.55)),'open':((s*.5*w,-.02,shz-.33),(s*.66*w,-.26,shz-.42))}[p]
        h=Vector(hd); e=Vector(el); d=(h-e).normalized(); big=1.35 if kind=='robe' else 1
        m=Vector(a).lerp(e,.3); limb([a,tuple(m+Vector((s*.035,0,.03))),el,tuple(h-d*.04)],[.075,.115,.1,.085*big],sl,ch); limb([tuple(h-d*.09),tuple(h-d*.02)],[.105*big,.11*big],tr if kind!='vest' else tint(sl,.86),ch,.6); limb([tuple(h-d*.02),tuple(h+d*.09),tuple(h+d*.17)],[.062,.08,.045],o['skin'],ch,.8,flat=.75)
    if o.get('bag'):
        x=.36*w; limb([(-.24*w,-.17,T(.93)),(-.05,-.245,T(.6)),(.2*w,-.235,zb+.12),(x,-.12,zb-.08)],[.032]*4,'#6B3F22',lw=.6,flat=.5); loft([(L-.32,.15,.17,x,-.05),(L+.02,.16,.18,x,-.05)],'#8A5530',.16); loft([(L-.13,.17,.19,x,-.05),(L+.05,.165,.185,x,-.05)],'#B07440',.16,.8)
    if o.get('scarf'):
        c=o['scarf']; loft([(top-.13,.2,.18,lean),(top-.02,.255,.23,lean),(top+.08,.19,.18,lean,.0)],c,ch); limb([(-.12+lean,-.2,top-.06),(-.2+lean,-.27,top-.3),(-.17+lean,-.28,top-.52)],[.07,.085,.07],tint(c,.93),flat=.35)
    if o.get('cape'):
        c=o['cape']; loft([(T(.45),.44*w,.29,lean*.6,.02),(T(.72),.39*w,.26,lean*.8,.01),(T(.95),.27*w,.2,lean),(top+.03,.15,.15,lean)],c,ch); loft([(T(.45)-.01,.45*w,.30,lean*.6,.02),(T(.45)+.06,.437*w,.292,lean*.6,.02)],tr,ch,.6)
    loft([(top-.05,.09,.09,lean),(top+.12,.085,.085,lean,-.01)],tint(o['skin'],.9),ch,.6)
    with at(lean,-.02-.0,top+.05,o.get('turn',0),HD*o.get('hk',1),o.get('nod',0),o.get('tilt',0)): head(1,o,ch)
    if o.get('pole'):
        s=-1; x=s*.68*w; limb([(x,-.27,0),(x,-.27,top+.45)],[.04,.035],'#7A4A28'); limb([(x,-.27,top+.42),(x-.06,-.27,top+.62),(x-.3,-.27,top+.64),(x-.36,-.27,top+.5)],[.035,.035,.03,.025],'#E9A93A',lw=.8); lantern(x-.36,-.27,top-.02,1.0)
BUILD=dict(cut=dict(leg=.86,w=1.0,head=1.14,ch=.22))
YOU=dict(coat='#2A8C96',skin='#F0B884',hair='#5A3018',legs='#3E4468',scarf='#E9A33A',bag=1,pose=('hip','strap'),step=.1,hairdo='swept',tilt=3)
NOUR=dict(coat='#34489A',cape='#2B3A7C',skin='#A5663E',hair='#CFCAD2',old=1,wear='robe',hairdo='bun',pose=('pole','cross'),pole=1,lean=-.03,wide=.92,tall=1.1,jaw=.92,nose=1.25,nod=4)
FOLK=[dict(coat='#B8503C',skin='#C98A5A',hair='#2E1C16',hairdo='braid',wear='robe',sash='#F0B13C',pose=('open','hip'),wide=.86,tall=1.05),
 dict(coat='#5F8A4A',skin='#F0B884',hair='#C9803A',hairdo='swept',wear='vest',legs='#6B4A32',pose=('cross','cross'),tall=1.12,wide=.95,jaw=1.12),
 dict(coat='#7A5A9C',skin='#8A5534',hair='#22161A',hairdo='curls',wear='coat',pose=('wave','hang'),legs='#4A3A2C',wide=.95),
 dict(coat='#D9932F',skin='#E8AC78',hair='#5A3018',hairdo='crop',hat='brim',hatc='#8A5A30',wear='vest',shirt='#E9D3A2',legs='#4F5A3C',pose=('hip','hang'),wide=1.2,tall=.95,jaw=1.15,nose=1.25),
 dict(coat='#34699A',skin='#A5663E',hair='#2E1C16',hairdo='crop',hat='wrap',hatc='#C8553A',wear='coat',trim='#F6E6C4',pose=('hang','back'),tall=1.1,sash='#C8553A'),
 dict(coat='#C0587A',skin='#F3C49A',hair='#8A3A22',hairdo='bun',wear='coat',legs='#5A3A4A',pose=('open','strap'),bag=1,wide=.9,tall=.92),
 dict(coat='#3F7F6A',cape='#3F7F6A',skin='#C98A5A',hair='#3A241A',hairdo='crop',wear='robe',pose=('back','cross'),wide=1.12,tall=.95,jaw=1.1,trim='#E9D3A2'),
 dict(coat='#8A5A3A',skin='#F0B884',hair='#D9B25A',hairdo='crop',hat='cap',hatc='#6B7A3C',wear='vest',legs='#3E4468',pose=('hang','hip'),scarf='#C8553A',wide=.92)]
