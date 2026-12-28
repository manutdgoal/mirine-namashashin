import type { SupabaseClient } from "@supabase/supabase-js";

const titles = {login:"登录", signup:"注册账号", forgot:"发送重置邮件", reset:"保存新密码", home:"退出登录"};
type Mode = keyof typeof titles;

function errorMessage(code?: string) {
  switch (code) {
    case "invalid_credentials": return "邮箱或密码有误，请重新输入。";
    case "email_not_confirmed": return "请先点击邮件中的验证链接。";
    case "weak_password": return "密码强度不足，请使用更长且包含多种字符的密码。";
    case "same_password": return "新密码需要与原密码不同。";
    case "email_address_not_authorized": return "站点暂未开放外部邮箱发信。";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit": return "请求过于频繁，请稍后重试。";
    default: return "操作未完成，请检查网络或稍后重试。";
  }
}

export function mountAccount(panel: HTMLElement, client: SupabaseClient) {
  const { auth } = client;
  const redirect = new URL(import.meta.env.BASE_URL, location.origin).href;
  const hash = new URLSearchParams(location.hash.slice(1));
  const invalidLink = hash.has("error") || new URLSearchParams(location.search).has("error");
  let recovering = hash.get("type") === "recovery";
  let account = "";

  function draw(mode: Mode, message = "") {
    const signed = mode === "home" || mode === "reset";
    const link = (target: Mode, label: string) =>
      `<button type="button" class="link" data-mode="${target}">${label}</button>`;
    panel.innerHTML = `
      <h2>${mode === "home" ? "我的账号" : titles[mode]}</h2>
      <div class="identity"></div>
      <form>
        ${signed ? "" : '<label>邮箱<input name="email" type="email" autocomplete="email" required></label>'}
        ${mode === "forgot" || mode === "home" ? "" : `
          <label>${mode === "login" ? "密码" : "新密码（至少 8 位）"}
            <input name="password" type="password" required
              ${mode === "login" ? 'autocomplete="current-password"' : 'autocomplete="new-password" minlength="8"'}>
          </label>`}
        <button type="submit">${titles[mode]}</button>
      </form>
      <nav>${mode === "login" ? link("signup","注册账号")+link("forgot","忘记密码？")
        : signed ? (mode === "home" ? link("reset","修改密码") : link("home","返回账号"))
        : link("login","返回登录")}</nav>
      <p role="status"></p>`;
    panel.querySelector(".identity")!.textContent = signed ? account : "";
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
      status.textContent = "处理中…";
      try {
        const result = await (mode === "login" ? auth.signInWithPassword({email,password})
          : mode === "signup" ? auth.signUp({email,password,options:{emailRedirectTo:redirect}})
          : mode === "forgot" ? auth.resetPasswordForEmail(email,{redirectTo:redirect})
          : mode === "reset" ? auth.updateUser({password})
          : auth.signOut({scope:"local"}));
        if (result.error) {
          status.textContent = errorMessage(result.error.code);
          return;
        }
        if (mode === "reset") {
          recovering = false;
          draw("home","密码已更新。");
        } else if (mode === "forgot" || (mode === "signup" && !account)) {
          draw("login", mode === "forgot" ? "如邮箱已注册，请查收重置链接。" : "请查收验证邮件，已注册的邮箱可直接登录。");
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
    draw(session ? (recovering ? "reset" : "home") : "login",
      invalidLink && !session ? "邮件链接无效或已过期，请重新申请。" : "");
  });
}
