import {ui} from "../lib/ui"
import { importButton } from "../gallery/archive";
import type { SupabaseClient } from "@supabase/supabase-js";

export async function showRole(box: HTMLElement, client: SupabaseClient, id: string) {
  if (!box.isConnected) return;
  box.textContent = ui("正在读取权限…");
  const roles = await client.from("user_roles").select("role").eq("user_id", id);
  if (!box.isConnected) return;
  if (roles.error || !roles.data?.length) {
    box.textContent = ui("角色读取失败，请刷新页面。");
    return;
  }
  const names = roles.data.map(row => row.role);
  const admin = names.includes("admin");
  box.textContent = admin ? ui("管理员") : names.includes("reviewer") ? ui("审核员") : ui("普通会员");
  if (!admin) return;
  const details = document.createElement("details");
  details.innerHTML = `<summary>${ui("管理中心")}</summary><div aria-live="polite"></div>`;
  box.append(details);
  importButton(details,client);
  const stats = details.querySelector("div")!;
  details.ontoggle = async () => {
    stats.replaceChildren();
    if (!details.open) return;
    stats.textContent = ui("读取中…");
    const check = await client.rpc("is_admin");
    if (check.data !== true || check.error) {
      stats.textContent = ui("无法确认管理员权限，请刷新页面。");
      return;
    }
    const rows = await Promise.all([
      ["user_roles",ui("会员人数"),"role","member"],
      ["submissions",ui("待审核投稿"),"status","pending"],
      ["photos",ui("已发布写真"),"status","published"]
    ].map(async ([table,label,column,value]) => {
      const {count,error} = await client.from(table).select("*",{count:"exact",head:true}).eq(column,value);
      return label + "　" + (error || count === null ? ui("读取失败") : count);
    }));
    if (details.open && box.isConnected) stats.textContent = rows.join("\n");
  };
}
