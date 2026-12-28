import sys,os,struct,collections,math
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from geo import ch,find,U
D=sys.argv[1]; R=collections.Counter(); fails=[]; shown=0; un=collections.Counter()
def split(b,j,e):
    """returns list of (unpack,addr,num,offset)"""
    out=[]; i=j
    def vifrun(i,e):
        while i+4<=e:
            x=struct.unpack_from("<I",b,i)[0]; c=x>>24&0x7f; n=x>>16&255; im=x&0xffff; i+=4
            if c&0x60==0x60:
                k=U.get(c&0x6f); 
                if not k: raise ValueError("unpack %x"%c)
                n=n or 256; out.append((c&0x6f,im&0x3ff,n,i)); i+=(k[0]*k[1]*n+3)&~3
            elif c==0x20: i+=4
            elif c in(0x30,0x31): i+=16
            elif c==0x4a: i+=(n or 256)*8
            elif c in(0x50,0x51): i+=(im or 65536)*16
            elif c>0x17: raise ValueError("vif %x"%c)
    pend=[]
    while i+16<=e:
        t,a,v0,v1=struct.unpack_from("<4I",b,i); q=t&0xffff; id=t>>28&7; i+=16
        if id==3: pend.append((a,q,v0,v1)); continue           # ref
        if id in(1,6):                                          # cnt/ret: vif codes in tag + inline data
            sv=struct.pack("<II",v0,v1); s=i-8; vifrun(s,min(e,i+q*16)); i+=q*16
            if id==6: break
        else: raise ValueError("dma id %d"%id)
    return out,pend,i
for dp,_,fs in os.walk(D):
    if "/pack" in dp: continue
    for f in fs:
        if not f.endswith(".rp2"): continue
        p=os.path.join(dp,f); rel=os.path.relpath(p,D); cat=rel.split("/")[0]; b=open(p,"rb").read()
        for o,n in find(b,0,len(b),[0x10,0x1a,0xf]):
            s=list(ch(b,o,o+n)); q0=s[0][1]; fmt,tri,ver,mt=struct.unpack_from("<4I",b,q0)
            if not fmt&0x01000000: continue
            sx,sy,sz,sr=struct.unpack_from("<4f",b,q0+16)
            ext=[x for x in s if x[0]==3][0]; kids={t:(q,m) for t,q,m in ch(b,ext[1],ext[1]+ext[2])}
            if 0x510 not in kids: R[cat,"no native data"]+=1; continue
            q,m=kids[0x510]; h=next(iter(ch(b,q,q+m))); j=h[1]+4; e=h[1]+h[2]; pts=[]; att=collections.Counter(); err=None
            try:
                while j+8<=e:
                    z,fl=struct.unpack_from("<II",b,j); j+=8
                    u,pend,_=split(b,j,j+z)
                    if pend: att["ref"]+=len(pend); un[cat,"flag",fl]+=1
                    for a,ad,k,off in u:
                        att[hex(a)]+=k
                        if a==0x68: pts+=[struct.unpack_from("<3f",b,off+12*t) for t in range(k)]
                        if a==0x6c and ad!=0 and False: pass
                    j+=z
            except Exception as ex: err=str(ex)
            if err: R[cat,"error "+err]+=1
            elif not pts: R[cat,"no positions",tuple(sorted(att))]+=1
            else:
                far=max(math.dist(x,(sx,sy,sz)) for x in pts); ok=far<=sr*1.02+1e-3
                R[cat,"inside sphere" if ok else "OUTSIDE"]+=1
                if not ok: fails.append((rel,round(far,2),round(sr,2)))
            if shown<1 and not pts:
                shown+=1; jj=h[1]; print(rel,hex(fmt),"tri",tri,"ver",ver); print(b[jj:jj+16*20].hex(" ",4))
print(R.most_common(30)); print(un); print(fails[:5])
