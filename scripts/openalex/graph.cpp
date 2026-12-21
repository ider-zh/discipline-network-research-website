// In-memory index, one projection file per task. Index zero is an absent work.
#include <algorithm>
#include <cassert>
#include <cstdlib>
#include <cstdint>
#include <fstream>
#include <unordered_map>
#include <unordered_set>
#include <vector>
#include <utility>
using namespace std;
using I = int64_t;
using U = uint32_t;
constexpr int L=4, K=320;
constexpr I LIMIT=10000000000LL;
struct Work {
  uint16_t *labels;
  int year;
  uint8_t n[L];
  bool proxy;
};
struct Degree {
  int in,out,rawIn,rawOut,first;
};
struct Stats {
  I raw=0,missing=0,self=0,repeated=0,invalid=0,edges=0,unknown[L]={},covered[L]={},multi[L]={},classified[L]={};
  I pairCount[L][K][K]={};
  unordered_map<int,I> byYear,proxyYear,rawYear;
};
Work *works;
Degree *degrees;
U *idx;
unordered_map<I,int> ids[L];
vector<Stats*> workers;
extern "C" void init(int n, Degree *d, int threads) {
  works = new Work[n+1]();
  degrees = d;
  idx = static_cast<U*>(calloc(LIMIT,sizeof(U)));
  assert(idx);
  for(int i=0;i<threads;i++) workers.push_back(new Stats());
}
extern "C" void dictionary(int layer, I id, int key) {
  assert(key<K && ids[layer].emplace(id,key).second);
}
struct List { const int *offset; const I *value; };
extern "C" void indexWorks(int worker,int base,int count,I *wid,int *years,bool *proxy,List *ls) {
  auto &st=*workers[worker];
  size_t total=0;
  for(int l=0;l<L;l++) total+=ls[l].offset[count];
  auto cursor=new uint16_t[total];
  for(int i=0;i<count;i++){
    U pos=base+i;
    assert(wid[i]>0 && wid[i]<LIMIT);
    U old=__atomic_exchange_n(idx+wid[i],pos,__ATOMIC_RELAXED);
    assert(old==0 && "duplicate W id");
    Work &w=works[pos];
    w.year=years[i]; w.proxy=proxy[i]; w.labels=cursor;
    for(int l=0;l<L;l++){
      auto begin=cursor;
      for(int j=ls[l].offset[i];j<ls[l].offset[i+1];j++){
        auto &dict=as_const(ids[l]);
        auto k=dict.find(ls[l].value[j]);
        if(k==dict.end()){ st.unknown[l]++; continue; }
        if(find(begin,cursor,k->second)==cursor) *cursor++=k->second;
      }
      assert(cursor-begin<256);
      w.n[l]=cursor-begin;
      st.covered[l]+=w.n[l]>0;
      st.multi[l]+=w.n[l]>1;
    }
  }
}
inline void activate(int *p,int year){
  int old=__atomic_load_n(p,__ATOMIC_RELAXED);
  while ((!old || old>year) && !__atomic_compare_exchange_n(p,&old,year,true,__ATOMIC_RELAXED,__ATOMIC_RELAXED)) {}
}
// Zero rejected references. Counters classify occurrences in order, except
// repeated which counts only excess copies of valid, non-self edges.
extern "C" void edges(int worker,int base,int count,const int *offset,I *refs){
  auto &st=*workers[worker];
  unordered_set<U> seen;
  vector<U> targets;
  for(int i=0;i<count;i++){
    int n=offset[i+1]-offset[i];
    if(!n) continue;
    U u=base+i;
    const Work &a=works[u];
    auto &d=degrees[u];
    st.raw+=n;
    targets.resize(n);
    for(int j=0;j<n;j++){
      I id=refs[offset[i]+j];
      targets[j]=(id>0 && id<LIMIT)?idx[id]:0;
    }
    seen.clear();
    for(int j=0;j<n;j++){
      I &id=refs[offset[i]+j];
      U v=targets[j];
      if(!v){
        if(!id) st.invalid++; else st.missing++;
        id=0; continue;
      }
      const Work &b=works[v];
      int year=(a.year && b.year)?max(a.year,b.year):0;
      st.rawYear[year]++;
      d.rawOut++;
      __atomic_fetch_add(&degrees[v].rawIn,1,__ATOMIC_RELAXED);
      if(v==u){ st.self++; id=0; continue; }
      if(!seen.insert(v).second){ st.repeated++; id=0; continue; }
      d.out++;
      __atomic_fetch_add(&degrees[v].in,1,__ATOMIC_RELAXED);
      if(year){
        activate(&d.first,year);
        activate(&degrees[v].first,year);
      }
      st.edges++;
      st.byYear[year]++;
      if(a.proxy && b.proxy) st.proxyYear[year]++;
      auto p=a.labels,q=b.labels;
      for(int l=0;l<L;l++){
        if(a.n[l] && b.n[l]){
          st.classified[l]++;
          for(int x=0;x<a.n[l];x++)
            for(int y=0;y<b.n[l];y++) st.pairCount[l][p[x]][q[y]]++;
        }
        p+=a.n[l]; q+=b.n[l];
      }
    }
  }
}
extern "C" void finish(const char *path){
  ofstream out(path);
  out<<"metric,l,i,j,n\n";
  for(auto p:workers){
    auto &s=*p;
    #define DUMP(k) out<<#k<<",-1,0,0,"<<s.k<<"\n"
    DUMP(raw); DUMP(invalid); DUMP(missing); DUMP(self); DUMP(repeated); DUMP(edges);
    for(auto [y,n]:s.byYear) out<<"year,-1,"<<y<<",0,"<<n<<"\n";
    for(auto [y,n]:s.rawYear) out<<"rawYear,-1,"<<y<<",0,"<<n<<"\n";
    for(auto [y,n]:s.proxyYear) out<<"proxyYear,-1,"<<y<<",0,"<<n<<"\n";
    for(int l=0;l<L;l++){
      #define LEVEL(k) out<<#k<<","<<l<<",0,0,"<<s.k[l]<<"\n"
      LEVEL(unknown); LEVEL(covered); LEVEL(multi); LEVEL(classified);
      for(int i=0;i<K;i++) for(int j=0;j<K;j++)
        if(auto n=s.pairCount[l][i][j]) out<<"pair,"<<l<<","<<i<<","<<j<<","<<n<<"\n";
    }
  }
  out.flush(); assert(out.good());
}
