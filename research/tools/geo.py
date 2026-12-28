import sys,struct,collections,os,glob
def ch(b,i,e):
    while i+12<=e:
        t,n,v=struct.unpack_from("<III",b,i); yield t,i+12,n; i+=12+n
def find(b,i,e,path):
    for t,o,n in ch(b,i,e):
        if t==path[0]:
            if len(path)==1: yield o,n
            else: yield from find(b,o,o+n,path[1:])
U={0x60:(1,4),0x61:(1,2),0x62:(1,1),0x64:(2,4),0x65:(2,2),0x66:(2,1),0x68:(3,4),0x69:(3,2),0x6a:(3,1),0x6c:(4,4),0x6d:(4,2),0x6e:(4,1)}
def vif(b,i,e):
    out=[]; bad=0
    while i+4<=e:
        x=struct.unpack_from("<I",b,i)[0]; c=x>>24&0x7f; n=x>>16&255; im=x&0xffff; i+=4
        if c&0x60==0x60:
            k=U.get(c&0x6f)
            if not k: bad+=1; break
            n=n or 256; z=(k[0]*k[1]*n+3)&~3; out.append((c&0x6f,im&0x3ff,n,i,im>>14&1)); i+=z
        elif c in(0,1,2,3,4,5,6,7,0x10,0x11,0x13,0x14,0x15,0x17): pass
        elif c==0x20: i+=4
        elif c in(0x30,0x31): i+=16
        elif c==0x4a: i+=(n or 256)*8
        elif c in(0x50,0x51): i+=(im or 65536)*16
        else: bad+=1; break
    return out,bad
if __name__=="__main__":
    p=sys.argv[1]; b=open(p,"rb").read(); g=0
    for o,n in find(b,0,len(b),[0x10,0x1a,0xf]):
        s=list(ch(b,o,o+n)); fmt,tri,ver,mt=struct.unpack_from("<4I",b,s[0][1]); ext=[x for x in s if x[0]==3][0]
        kids=[(hex(t),m) for t,_,m in ch(b,ext[1],ext[1]+ext[2])]
        print("geom",g,"fmt",hex(fmt),"tri",tri,"vert",ver,"ext",kids); g+=1
        for t,q,m in ch(b,ext[1],ext[1]+ext[2]):
            if t==0x510 and g<=3:
                print("  native", b[q:q+12].hex(" ",4), "plat",struct.unpack_from("<I",b,q+12)[0]); j=q+16
                print("  ",b[j:j+128].hex(" ",4))
                while j+8<=q+m:
                    z,f=struct.unpack_from("<II",b,j); j+=8
                    out,bad=vif(b,j,j+z); c=collections.Counter((hex(a),ad) for a,ad,_,_,_ in out); tot=collections.Counter()
                    for a,ad,k,_,_ in out: tot[hex(a),ad]+=k
                    print("   split size",z,"flag",f,"unpacks",dict(list(c.items())[:8]),"verts",dict(list(tot.items())[:8]),"bad",bad); j+=z
        if g>6: break
