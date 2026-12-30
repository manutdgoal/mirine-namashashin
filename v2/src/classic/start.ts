import {changes} from "./manage"
import {readStatic} from './resilient'
import {ui} from "../lib/ui"
import {Community} from "./community";
import {installCenter} from "./center";
import "./theme.css";
import markup from "./layout.html?raw";
import {supabase} from "../lib/supabase";
import {mountAccount} from "../auth/account";
import styles from "../auth/account.css?inline";
import {Cloud} from "./cloud";
// @ts-expect-error Preserved classic view has an untyped JS entry.
import {start} from "./view.js";
const app=document.querySelector("#app")!;
const auth=document.createElement("dialog");
auth.id="cloudProfile";
const shadow=document.createElement("div");
auth.append(shadow);
const root=shadow.attachShadow({mode:"open"});
root.innerHTML='<style>'+styles+`*{box-sizing:border-box}button{cursor:pointer}#close{position:absolute;right:20px;top:18px;background:none;font-size:22px;border:0;color:#644584}</style><button id="close" aria-label="${ui("关闭")}">×</button><div id="account">${ui("读取中…")}</div>`;
root.querySelector("button")!.onclick=()=>auth.close();
const recovery=location.hash.includes("type=recovery")||location.hash.includes("error=");
async function init(){
 if(!supabase)throw Error();
 const pending=changes(supabase)
 const catalog=await readStatic("./archive/catalog.bin",async response=>{
  if(!response.body)throw Error()
  const parsed=await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).json()
  if(!parsed?.members?.length||!parsed.series?.length)throw Error()
  return parsed
 })
 catalog.changes=await pending
 const {data}=await supabase.auth.getSession();
 const id=data.session?.user.id||"";
 app.outerHTML=markup;
 document.body.append(auth);
 document.addEventListener('albumlanguage',()=>root.querySelector("button")!.setAttribute('aria-label',ui('关闭')));
 const profile=()=>{if(!auth.open)auth.showModal()};
 mountAccount(root.querySelector("#account")!,supabase);
 supabase.auth.onAuthStateChange((event,s)=>{
   if((s?.user.id||"")!==id&&event!=="TOKEN_REFRESHED")location.reload();
   if(event==="PASSWORD_RECOVERY")profile();
 });
 if(recovery)profile();
 const hub=new Community(supabase,id);
 start(hub,catalog,new Cloud(supabase,id),profile,id ? installCenter.bind(null,root,auth,supabase,id) : null);
}
void init().catch(()=>{
 document.documentElement.classList.remove("opening-book");
 document.body.innerHTML=`<p style="padding:3rem">${ui("图鉴加载失败，请刷新或")}<a href="?view=compact">${ui("打开简洁版")}</a>。<button type="button">${ui("重试")}</button></p>`;
 document.body.querySelector("button")!.onclick=()=>location.reload();
});
