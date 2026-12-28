import sys,os,struct,collections
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from geo import ch,find,vif
D=sys.argv[1]; k0=lambda k:{1:36,2:24}.get(k,0)
G=collections.defaultdict(collections.Counter); A=collections.Counter(); T=collections.Counter(); N=collections.Counter(); shown=0; tb=0; badv=[]
def top(b,want):
    for t,o,n in ch(b,0,len(b)):
        if t==want: yield o,n
for dp,_,fs in os.walk(D):
    if "/pack" in dp: continue
    for f in fs:
        if not f.endswith(".rp2"): continue
        p=os.path.join(dp,f); rel=os.path.relpath(p,D); cat=rel.split("/")[0]; b=open(p,"rb").read()
        for o,n in find(b,0,len(b),[0x10,0x1a,0xf]):
            s=list(ch(b,o,o+n)); fmt,tri,ver,mt=struct.unpack_from("<4I",b,s[0][1]); nat=bool(fmt&0x01000000)
            ext=[x for x in s if x[0]==3][0]; kids={t:(q,m) for t,q,m in ch(b,ext[1],ext[1]+ext[2])}
            G[cat]["native" if nat else "plain"]+=1; G[cat]["skinned"]+=0x116 in kids; G[cat]["native+skin"]+=nat and 0x116 in kids; G[cat]["verts"]+=ver; G[cat]["tris"]+=tri
            if 0x510 in kids:
                q,m=kids[0x510]; h=list(ch(b,q,q+m)); 
                if h and h[0][0]==1: j=h[0][1]; e=j+h[0][2]
                else: j,e=q,q+m
                plat=struct.unpack_from("<I",b,j)[0]; j+=4; sig=collections.Counter(); bad=0
                while j+8<=e:
                    z,fl=struct.unpack_from("<II",b,j); j+=8
                    if z<=0 or j+z>e: bad+=1; break
                    u,x=vif(b,j,j+z); bad+=x
                    for a,ad,k,_,_ in u: sig[hex(a)]+=k
                    j+=z
                N["plat",plat,"flag-ok" if not bad else "bad"]+=1; N["attrs",tuple(sorted(sig))]+=1
                if shown<2 and cat=="map": shown+=1; print("sample",rel,"fmt",hex(fmt),"tri",tri,"ver",ver,dict(sig),"bad",bad)
        for want in (0x1b,):
            for o,n in top(b,want):
                v,k,fr,fl,dur=struct.unpack_from("<iiiif",b,o); A[cat,"type",k,"exact" if n==20+k0(k)*fr else "size?"]+=1
        for o,n in find(b,0,len(b),[0x16,0x15]):
            c=list(ch(b,o,o+n)); tb+=1
            hs=[x for x in ch(b,c[3][1],c[3][1]+c[3][2])]
            w,h,dep,rf=struct.unpack_from("<4I",b,hs[0][1]); T[cat,b[c[0][1]:c[0][1]+4],dep,hex(rf)]+=1
        # chunk-group level content (anim files)
for k,v in G.items(): print("geometry",k,dict(v))
print("native",N.most_common(12)); print("anims",A.most_common(8)); print("textures",tb,T.most_common(14))
