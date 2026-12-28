import {catalog} from "./gallery/archive";
import "./styles.css";
import "./auth/account.css";
import "./gallery/shelf.css";
import { supabase } from "./lib/supabase";
import { mountAccount } from "./auth/account";

document.querySelector("#app")!.innerHTML=`
<main class="shell">
<header class="topbar"><a class="brand" href="./"><span class="brand-mark">M</span>
<span><strong>Mirine Archive</strong><small>PHOTO ARCHIVE</small></span></a>
<nav><a href="../">旧版图鉴</a> <button id="login">登录 / 注册</button></nav></header>
<dialog id="profile"><form method="dialog"><button aria-label="关闭账号">×</button></form>
<section id="account">读取中…</section></dialog>
<section class="shelf"><small>NOGIZAKA46　 /　GENERATION 06</small><h1>六期生写真图鉴</h1>
<div id="filters"><select aria-label="选择成员"></select><input type="search" placeholder="搜索系列、分类或年月" aria-label="搜索系列">
<label><input type="checkbox"> 只看缺图</label></div>
<div id="pages"><span role="status">正在读取云端目录…</span><button disabled>上一页</button><button disabled>下一页</button></div>
<div id="albums"></div></section></main>`;
const dialog=document.querySelector<HTMLDialogElement>("#profile")!;
const login=document.querySelector<HTMLButtonElement>("#login")!;
login.onclick=()=>dialog.showModal();
if(supabase){
 const recovery=location.hash.includes("type=recovery")||location.hash.includes("error=");
 mountAccount(document.querySelector("#account")!,supabase);
 supabase.auth.onAuthStateChange((event,session)=>{
   login.textContent=session?"我的账号":"登录 / 注册";
   if(event==="PASSWORD_RECOVERY"&&!dialog.open)dialog.showModal();
 });
 if(recovery)dialog.showModal();
 void catalog(supabase);
}
