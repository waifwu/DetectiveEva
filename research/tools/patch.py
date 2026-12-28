import sys,struct
d=open(sys.argv[1],"rb").read()
ri=0x389dd8; print("gp",hex(struct.unpack_from("<I",d,ri+20)[0]))
t=d[0x80:0x80+0x389d00]; n=len(t)//4
w=list(struct.unpack("<%dI"%n,t)); c={}
for i,x in enumerate(w):
    op=x>>26; f=x&63; k=None
    if op==0x1f: w[i]=(x&0x03ffffff)|(0x3f<<26); k="sq"
    elif op==0x1e: w[i]=(x&0x03ffffff)|(0x37<<26); k="lq"
    elif op==0 and f==0x18 and (x>>11&31) and not (x>>6&31): w[i]=(0x1c<<26)|(x&0x03fff800)|2; k="mult3"
    elif op==0x1c and (x&0x7ff)==0x628 and (x>>16&31)==0: w[i]=(x&0x03fff800)|0x2d; k="paddub-move"
    elif op==0x1c and (x&0x7ff)==0x4a9 and (x>>21&31)==0: w[i]=(x&0x03fff800)|0x2d; k="por-move"
    if k: c[k]=c.get(k,0)+1
open(sys.argv[2],"wb").write(struct.pack("<%dI"%n,*w)); print(c)
