import sys,os,re,collections
r=sys.argv[1]; A={}
for dp,_,fs in os.walk(r):
    for f in fs:
        p=os.path.join(dp,f); t=open(p,encoding="utf-8").read(); A[os.path.relpath(p,r)[:-4]]=re.sub(r"//.*","",re.sub(r"/\*.*?\*/","",t,flags=re.S))
C=collections.defaultdict(collections.Counter)
for k,t in A.items():
    c=C[k.split("/")[0]]; c["files"]+=1; c["lines"]+=sum(1 for l in t.splitlines() if l.strip()); c["msg"]+=len(re.findall(r"<m[ >]",t)); c["voice"]+=len(re.findall(r"<v ",t)); c["battle"]+=len(re.findall(r"<battle ",t)); c["choice"]+=len(re.findall(r"<(?:sel|itemsel|movesel|talksel|looksel|area|testimony) ",t))
for k in sorted(C): print(k,dict(C[k]))
for k in sorted(A):
    m=re.search(r's\[15\]="([^"]+)"',A[k])
    if m: print("title",k,m[1])
print("battles",{k:re.findall(r"<battle (\d+)",t) for k,t in sorted(A.items()) if "<battle " in t})
g=collections.Counter()
for k,t in A.items():
    for a in re.findall(r"<(?:move|jump|file|include|call) +([^>]*)>",t):
        a=a.strip(); g["file ok" if a in A else ("label" if re.search(r"^\s*\*?#?\[?"+re.escape(a)+r"\b",t,re.M) else "unresolved")]+=1
print("targets",g)
L=sorted({l.strip()[:60] for t in A.values() for l in t.splitlines() if re.match(r"\s*[\[\*#:@]",l)})[:25]; print("label-ish",L)
print("exprs",collections.Counter(re.sub(r"\d+","N",x) for t in A.values() for x in re.findall(r"\bif ([^{\n]+)",t)).most_common(25))
print("assign",collections.Counter(re.sub(r"\d+","N",re.sub(r'"[^"]*"','"S"',x)) for t in A.values() for x in re.findall(r"^\s*([fns]\[[^\n]{1,40})",t,re.M)).most_common(12))
