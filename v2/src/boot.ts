const params=new URLSearchParams(location.search);
const compact=params.get("view")==="compact"||["month","size","missing","q"].some(k=>params.has(k));
if(compact) {
  void import("./main").then(()=>{
    const back=document.querySelector<HTMLAnchorElement>("nav a");
    if(back){back.href="./";back.textContent="经典版"}
  });
}else{
  for(const href of ['./archive/catalog.bin','./feed/latest.json']){
    const link=document.createElement('link');
    Object.assign(link,{rel:'preload',as:'fetch',crossOrigin:'anonymous',href});
    document.head.append(link);
  }
  if(params.has('member')) document.documentElement.classList.add('opening-book');
  void import("./classic/start").catch(()=>{
    document.documentElement.classList.remove('opening-book');
    document.body.innerHTML='<p style="padding:3rem">图鉴加载失败。<a href="?view=compact">打开简洁版</a></p>';
  });
}
