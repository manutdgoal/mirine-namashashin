import {ui} from "./lib/ui"
import {catalog} from "./gallery/shelf";
import "./styles.css";
import "./auth/account.css";
import "./gallery/shelf.css";
import { supabase } from "./lib/supabase";
import { mountAccount } from "./auth/account";

document.querySelector("#app")!.innerHTML=`
<main class="shell">
<header class="topbar"><a class="brand" href="./"><span class="brand-mark">M</span>
<span><strong>Mirine Archive</strong><small>PHOTO ARCHIVE</small></span></a>
<nav><a href="./">${ui("经典版")}</a> <button id="login">${ui("登录 / 注册")}</button></nav></header>
<dialog id="profile"><form method="dialog"><button aria-label="${ui("关闭账号")}">×</button></form>
<section id="account">${ui("读取中…")}</section></dialog>
<section class="shelf"><small>NOGIZAKA46　 /　GENERATION 06</small><h1>${ui("六期生写真图鉴")}</h1>
<div id="filters">
<select id="member" aria-label="${ui("选择成员")}"></select>
<select id="month" aria-label="${ui("发布月份")}"><option value="">${ui("全部月份")}</option></select>
<input type="search" placeholder="${ui("搜索系列、分类或年月")}" aria-label="${ui("搜索系列")}">
<select id="mine" aria-label="${ui("个人筛选")}"><option value="">${ui("全部系列")}</option><option value="favorites">${ui("有收藏")}</option><option value="owned_photos">${ui("有持有")}</option><option value="incomplete">${ui("未集齐")}</option><option value="complete">${ui("已集齐")}</option></select>
</div>
<div id="sizes" role="group" aria-label="${ui("每套应有张数")}"></div>
<div id="pages"><span role="status">${ui("正在读取云端目录…")}</span><label><input type="checkbox"> ${ui("只看缺图")}</label><button id="share">${ui("复制筛选链接")}</button><button id="export" hidden>${ui("导出本成员清单")}</button><button id="clear">${ui("重置筛选")}</button></div>
<div id="progress"></div><div id="feedback" role="status"></div>
<div id="albums"></div><button id="more" hidden>${ui("加载更早月份")}</button></section></main>`;
const dialog=document.querySelector<HTMLDialogElement>("#profile")!;
const login=document.querySelector<HTMLButtonElement>("#login")!;
login.onclick=()=>dialog.showModal();
if(supabase){
 const recovery=location.hash.includes("type=recovery")||location.hash.includes("error=");
 mountAccount(document.querySelector("#account")!,supabase);
 supabase.auth.onAuthStateChange((event,session)=>{
   login.textContent=session?ui("我的账号"):ui("登录 / 注册");
   if(event==="PASSWORD_RECOVERY"&&!dialog.open)dialog.showModal();
 });
 if(recovery)dialog.showModal();
 void catalog(supabase);
}
