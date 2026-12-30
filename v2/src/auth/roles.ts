import {dashboard} from "./dashboard"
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
  dashboard(details,client);
  const maintenance=document.createElement('details')
  maintenance.innerHTML='<summary>'+ui('迁移工具')+'</summary>'
  details.append(maintenance)
  importButton(maintenance,client)
}
