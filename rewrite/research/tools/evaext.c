// evaext archive outdir manifest.tsv  - extracts Meitantei Evangelion DATA0x.DAT style containers
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <fcntl.h>
#include <unistd.h>
#include <errno.h>
#include <sys/stat.h>
#include <sys/mman.h>
typedef uint8_t u8; typedef uint32_t u32; typedef uint64_t u64;
static const u8*A; static u64 N;
static u32 rd(const u8*p){return p[0]|p[1]<<8|p[2]<<16|(u32)p[3]<<24;}
static u32 sum(const u8*p,u32 n){u32 h=0x23456789;for(u32 i=0;i<n;i++){u32 u=p[i]+h,s=(i+u)&31;h+=(u<<s)|(u>>((32-s)&31));}return h?h:0xAAAAAAAA;}
static const char* blk(u64 off,u8**out,u32*raw,u32*comp){
  if(off+12>N)return "header out of range";
  u32 r=rd(A+off)^0x1f84c9af,c=rd(A+off+4)^0x9ed835ab,k=rd(A+off+8),n=c?c:r;
  *raw=r;*comp=c; if((u64)n+off+12>N)return "size out of range"; if(r>(512u<<20))return "raw size too big";
  u8 x=(u8)(k+(k>>8)+(k>>16)+(k>>24)); if(!x)x=0xaa;
  u8*b=malloc((size_t)n+1); for(u32 i=0;i<n;i++)b[i]=A[off+12+i]^(k?x:0);
  if(k&&sum(b,n)!=k){free(b);return "checksum mismatch";}
  if(!c){b[r]=0;*out=b;return k?0:"no checksum";}
  u8*o=malloc((size_t)r+1),w[4096]; memset(w,0,sizeof w); u32 ip=0,op=0,wp=0xfee,f=0;
  while(op<r){ f>>=1; if(!(f&0x100)){if(ip>=n)break;f=b[ip++]|0xff00;}
    if(f&1){if(ip>=n)break;o[op++]=w[wp]=b[ip++];wp=(wp+1)&4095;}
    else{ if(ip+2>n)break; u32 p=b[ip]|(b[ip+1]&0xf0)<<4,l=(b[ip+1]&15)+3; ip+=2;
      for(u32 i=0;i<l&&op<r;i++){u8 v=w[(p+i)&4095];o[op++]=v;w[wp]=v;wp=(wp+1)&4095;} } }
  free(b); if(op!=r){free(o);return "short decompress";}
  if(n-ip>8){free(o);return "unused compressed input";}
  o[r]=0;*out=o;return 0;}
static int safe(const char*s){ if(!*s||*s=='/')return 0; for(const char*p=s;*p;){const char*e=strchr(p,'/');size_t l=e?(size_t)(e-p):strlen(p);
   if(!l||(l==1&&p[0]=='.')||(l==2&&p[0]=='.'&&p[1]=='.'))return 0; p+=l; if(e)p++; } for(const char*p=s;*p;p++)if((u8)*p<0x20||*p=='\\')return 0; return 1;}
typedef struct{u64 a,b;}R; static int cr(const void*x,const void*y){u64 a=((R*)x)->a,b=((R*)y)->a;return a<b?-1:a>b;}
int main(int c,char**v){
  if(c!=4)return 2; int fd=open(v[1],O_RDONLY); struct stat st; if(fd<0||fstat(fd,&st))return 2; N=st.st_size;
  A=mmap(0,N,PROT_READ,MAP_PRIVATE,fd,0); if(A==MAP_FAILED)return 2;
  u8*ix;u32 ir,ic; const char*e=blk(0,&ix,&ir,&ic); if(e){fprintf(stderr,"%s: index: %s\n",v[1],e);return 1;}
  u64 base=12+(u64)(ic?ic:ir); if(mkdir(v[2],0755)&&errno!=EEXIST)return 2; FILE*m=fopen(v[3],"wx"); if(!m){perror(v[3]);return 2;}
  fprintf(m,"name\toffset\traw\tcomp\tstatus\n"); u32 p=0,n=0,ok=0,bad=0; u64 tot=0; R*rs=malloc(sizeof(R)*(ir/12+2)); rs[0]=(R){0,base}; u32 nr=1;
  while(p+12<=ir){ u32 l=ix[p]|ix[p+1]<<8; if(!l)break; if(p+12+l>ir){fprintf(stderr,"index entry overruns\n");bad++;break;}
    char nm[1024]; u32 q=l<1023?l:1023; memcpy(nm,ix+p+12,q); nm[q]=0; u32 h=rd(ix+p+4); u64 off=base+rd(ix+p+8); n++;
    u8*d=0;u32 r=0,k=0; e=0; if(sum((u8*)nm,strlen(nm))!=h)e="name hash mismatch"; else if(!safe(nm))e="unsafe name"; else e=blk(off,&d,&r,&k);
    int nochk=e&&!strcmp(e,"no checksum");
    if(!e||nochk){ char f[2048]; snprintf(f,sizeof f,"%s/%s",v[2],nm);
      for(char*s=f+strlen(v[2])+1;(s=strchr(s,'/'));s++){*s=0;if(mkdir(f,0755)&&errno!=EEXIST){perror(f);return 2;}*s='/';}
      int o=open(f,O_WRONLY|O_CREAT|O_EXCL|O_NOFOLLOW,0644);
      for(int t=2;o<0&&errno==EEXIST&&t<10;t++){char g[2100];char*dot=strrchr(f,'.');int sl=dot&&!strchr(dot,'/')?(int)(dot-f):(int)strlen(f);snprintf(g,sizeof g,"%.*s~%d%s",sl,f,t,f+sl);o=open(g,O_WRONLY|O_CREAT|O_EXCL|O_NOFOLLOW,0644);if(o>=0)fprintf(stderr,"duplicate saved as %s\n",strrchr(g,'/')+1);}
      if(o<0)e=errno==EEXIST?"duplicate name":"open failed";
      else{u32 w=0;while(w<r){ssize_t z=write(o,d+w,r-w);if(z<=0){perror(f);return 2;}w+=z;}close(o);tot+=r;rs[nr++]=(R){off,off+12+(k?k:r)};} }
    fprintf(m,"%s\t%llu\t%u\t%u\t%s\n",nm,off,r,k,e?e:"ok"); if(e&&!nochk)bad++;else ok++; free(d); p+=12+l; }
  fclose(m); qsort(rs,nr,sizeof(R),cr); u64 end=0,gap=0; u32 ov=0; for(u32 i=0;i<nr;i++){if(rs[i].a>end)gap+=rs[i].a-end; if(rs[i].a<end)ov++; if(rs[i].b>end)end=rs[i].b;}
  printf("%s: entries %u ok %u bad %u  out %.1f MB  gaps %llu  overlaps %u  tail-left %llu of %llu\n",strrchr(v[1],'/')?strrchr(v[1],'/')+1:v[1],n,ok,bad,tot/1e6,gap,ov,N-end,N);
  return bad?1:0;}
