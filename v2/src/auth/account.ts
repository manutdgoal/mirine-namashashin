import {ui} from "../lib/ui"
import { showRole } from "./roles";
import type { SupabaseClient } from "@supabase/supabase-js";

const titles = () => ({login:ui("登录"), signup:ui("注册账号"), forgot:ui("发送重置邮件"), reset:ui("保存新密码"), home:ui("退出登录")});
type Mode = keyof ReturnType<typeof titles>;

function errorMessage(code?: string, message = "", status?: number) {
  const ref = [status, code && /^[a-z0-9_]{1,64}$/.test(code) ? code : ""].filter(Boolean).join(" / ");
  const suffix = ref ? "（" + ref + "）" : "";
  if (/sending (confirmation|recovery|magic link) email/i.test(message))
    return ui("邮件发送失败，请联系站长检查 SMTP 发信日志。") + suffix;
  if (/database error/i.test(message))
    return ui("账号数据库写入失败，请联系站长检查注册触发器。") + suffix;
  if (/fetch failed|failed to fetch|networkerror|load failed/i.test(message))
    return ui("浏览器未能连接认证服务，请检查网络或浏览器拦截设置。");
  switch (code) {
    case "signup_disabled":
    case "email_provider_disabled": return ui("站点暂未开放邮箱注册。") + suffix;
    case "email_address_invalid": return ui("邮箱地址未被接受，请检查拼写。") + suffix;
    case "user_already_exists": return ui("请尝试登录或找回密码。") + suffix;
    case "captcha_failed": return ui("人机验证未通过，请联系站长。") + suffix;
    case "invalid_credentials": return ui("邮箱或密码有误，请重新输入。");
    case "email_not_confirmed": return ui("请先点击邮件中的验证链接。");
    case "weak_password": return ui("密码强度不足，请使用更长且包含多种字符的密码。");
    case "same_password": return ui("新密码需要与原密码不同。");
    case "email_address_not_authorized": return ui("站点暂未开放外部邮箱发信。");
    case "over_email_send_rate_limit":
    case "over_request_rate_limit": return ui("请求过于频繁，请稍后重试。");
    default: return ref ? ui("认证请求失败，请将以下编号反馈给站长。") + suffix : ui("未收到有效的认证结果，请刷新页面后重试。");
  }
}

export function mountAccount(panel: HTMLElement, client: SupabaseClient) {
  const { auth } = client;
  const redirect = new URL(import.meta.env.BASE_URL, location.origin).href;
  const hash = new URLSearchParams(location.hash.slice(1));
  const invalidLink = hash.has("error") || new URLSearchParams(location.search).has("error");
  let recovering = hash.get("type") === "recovery";
  let account = "";
  let userId = "";

  let current:Mode="login";
  document.addEventListener("albumlanguage",()=>{
    const email=panel.querySelector<HTMLInputElement>('[name=email]')?.value;
    draw(current);
    const input=panel.querySelector<HTMLInputElement>('[name=email]');
    if(input&&email)input.value=email;
  });
  function draw(mode: Mode, message = "") {
    current=mode;
    const signed = mode === "home" || mode === "reset";
    const link = (target: Mode, label: string) =>
      `<button type="button" class="link" data-mode="${target}">${label}</button>`;
    panel.innerHTML = `
      <h2>${mode === "home" ? ui("我的账号") : titles()[mode]}</h2>
      <div class="identity"></div>
      <form>
        ${signed ? "" : `<label>${ui("邮箱")}<input name="email" type="email" autocomplete="email" required></label>`}
        ${mode === "forgot" || mode === "home" ? "" : `
          <label>${mode === "login" ? ui("密码") : ui("新密码（至少 8 位）")}
            <input name="password" type="password" required
              ${mode === "login" ? 'autocomplete="current-password"' : 'autocomplete="new-password" minlength="8"'}>
          </label>`}
        <button type="submit">${titles()[mode]}</button>
      </form>
      <nav>${mode === "login" ? link("signup",ui("注册账号"))+link("forgot",ui("忘记密码？"))
        : signed ? (mode === "home" ? link("reset",ui("修改密码")) : link("home",ui("返回账号")))
        : link("login",ui("返回登录"))}</nav>
      <p role="status"></p>`;
    panel.querySelector(".identity")!.textContent = signed ? account : "";
    if (mode === "home") {
      const role = document.createElement("div");
      role.className = "role";
      panel.querySelector(".identity")!.after(role);
      setTimeout(() => void showRole(role, client, userId), 0);
    }
    const status = panel.querySelector("p")!;
    status.textContent = message;
    for (const button of panel.querySelectorAll<HTMLButtonElement>("[data-mode]")) {
      button.onclick = () => draw(button.dataset.mode as Mode);
    }
    const form = panel.querySelector("form")!;
    form.onsubmit = async event => {
      event.preventDefault();
      const fields = new FormData(form);
      const email = String(fields.get("email")).trim();
      const password = String(fields.get("password"));
      const buttons = panel.querySelectorAll("button");
      buttons.forEach(b => b.disabled = true);
      status.textContent = ui("处理中…");
      try {
        const result = await (mode === "login" ? auth.signInWithPassword({email,password})
          : mode === "signup" ? auth.signUp({email,password,options:{emailRedirectTo:redirect}})
          : mode === "forgot" ? auth.resetPasswordForEmail(email,{redirectTo:redirect})
          : mode === "reset" ? auth.updateUser({password})
          : auth.signOut({scope:"local"}));
        if (result.error) {
          status.textContent = errorMessage(result.error.code, result.error.message, result.error.status);
          return;
        }
        if (mode === "reset") {
          recovering = false;
          draw("home",ui("密码已更新。"));
        } else if (mode === "forgot" || (mode === "signup" && !account)) {
          draw("login", mode === "forgot" ? ui("如邮箱已注册，请查收重置链接。") : ui("请查收验证邮件，已注册的邮箱可直接登录。"));
        }
      } catch {
        status.textContent = errorMessage();
      } finally {
        buttons.forEach(b => b.disabled = false);
      }
    };
  }

  auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY") recovering = true;
    if (event === "SIGNED_OUT") recovering = false;
    if (event === "TOKEN_REFRESHED" || event === "USER_UPDATED") return;
    const email = session?.user.email ?? "";
    if (event === "SIGNED_IN" && account && account === email) return;
    account = email;
    userId = session?.user.id ?? "";
    draw(session ? (recovering ? "reset" : "home") : "login",
      invalidLink && !session ? ui("邮件链接无效或已过期，请重新申请。") : "");
  });
}
