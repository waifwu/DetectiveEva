import sys,os,re,collections
r=sys.argv[1]
for sec in ("adv","btl",None):
    tags=collections.Counter(); kw=collections.Counter(); files=lines=0; ex={}; var=collections.Counter()
    for dp,_,fs in os.walk(r):
        rel=os.path.relpath(dp,r).split("/")[0]
        if sec and rel!=sec or (not sec and rel in("adv","btl")): continue
        for f in fs:
            t=open(os.path.join(dp,f),encoding="utf-8").read(); t=re.sub(r"/\*.*?\*/","",t,flags=re.S); files+=1
            for l in t.splitlines():
                l=re.sub(r"//.*","",l).strip()
                if not l: continue
                lines+=1
                for m in re.finditer(r"<([a-zA-Z_]\w*)([^<>]*)>",l): tags[m[1]]+=1; ex.setdefault(m[1],m[0][:70])
                s=re.sub(r"<[^<>]*>","",l)
                for m in re.finditer(r"\b(if|else|while|for|goto|return|call|jump|switch)\b",s): kw[m[1]]+=1
                for m in re.finditer(r"\b([a-z]+)\[",s): var[m[1]]+=1
    print("==",sec,"files",files,"code lines",lines,"distinct tags",len(tags)); print(" kw",dict(kw)," vars",dict(var))
    for k,c in tags.most_common(75): print(f"  {c:6d} {ex[k]}")
