import {ui,initializeLanguage} from "./lib/ui"
const lang=initializeLanguage()
document.title=ui("六期生写真图鉴")
const loading=document.querySelector("#app p")
if(loading)loading.textContent=ui("正在打开六期生图鉴…")
const params=new URLSearchParams(location.search);
const compact=params.get("view")==="compact"||["month","size","missing","q"].some(k=>params.has(k));
if(compact) {
  void import("./main").then(()=>{
    const back=document.querySelector<HTMLAnchorElement>("nav a");
    if(back){back.href="./?lang="+lang;back.textContent=ui("经典版")}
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
    document.body.innerHTML=`<p style="padding:3rem">${ui("图鉴加载失败。")}<a href="?view=compact&lang=${lang}">${ui("打开简洁版")}</a></p>`;
  });
}
