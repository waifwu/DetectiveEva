import sys,os,struct,zlib,collections
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from geo import ch,find
D,out=sys.argv[1:3]; R=collections.Counter(); k=0
def png(p,w,h,rgba):
    raw=b"".join(b"\0"+rgba[y*w*4:(y+1)*w*4] for y in range(h)); c=lambda t,d:struct.pack(">I",len(d))+t+d+struct.pack(">I",zlib.crc32(t+d))
    open(p,"wb").write(b"\x89PNG\r\n\x1a\n"+c(b"IHDR",struct.pack(">IIBBBBB",w,h,8,6,0,0,0))+c(b"IDAT",zlib.compress(raw,1))+c(b"IEND",b""))
A=[min(255,a*255//128) for a in range(256)]
for rel in sys.argv[3:]:
    b=open(os.path.join(D,rel),"rb").read()
    for o,n in find(b,0,len(b),[0x16,0x15]):
        c=list(ch(b,o,o+n)); nm=b[c[1][1]:c[1][1]+c[1][2]].split(b"\0")[0].decode("cp932","replace")
        hs=list(ch(b,c[3][1],c[3][1]+c[3][2])); w,h,dep,rf=struct.unpack_from("<4I",b,hs[0][1]); ps,pl=struct.unpack_from("<2I",b,hs[0][1]+48); q=hs[1][1]; tot=hs[1][2]
        hdr=80 if rf>>16&2 else 0; tw,th=struct.unpack_from("<2I",b,q+32) if hdr else (w,h)
        px=b[q+hdr:q+hdr+w*h*dep//8]; R[dep,"upload",("half" if tw*2==w else "same" if tw==w else "other"),"fits",len(px)==w*h*dep//8 and tot==ps+pl]+=1
        if dep==8:
            pal=b[q+ps+hdr:q+ps+hdr+1024]; P=[]
            for i in range(256):
                j=i+8 if i&0x18==8 else i-8 if i&0x18==16 else i; r=pal[j*4:j*4+4]; P.append(bytes((r[0],r[1],r[2],A[r[3]])))
            if tw*2==w:
                l=bytearray(w*h)
                for y in range(h):
                    bl=(y&~15)*w; ss=((y+2>>2)&1)*4; cy=((((y&~3)>>1)+(y&1))&7)*w*2; by=(y>>1)&1
                    for x in range(w): l[y*w+x]=px[bl+(x&~15)*2+cy+((x+ss)&7)*4+by+((x>>2)&2)]
                px=bytes(l)
            im=b"".join([P[v] for v in px])
        else: im=b"".join([px[i:i+3]+bytes((A[px[i+3]],)) for i in range(0,len(px),4)])
        png(f"{out}/{k:03d}.png",w,h,im); k+=1
print(k,R)
