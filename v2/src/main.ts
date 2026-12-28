import {catalog} from "./gallery/archive";
import { gallery } from "./gallery/pilot";
import "./styles.css";
import "./auth/account.css";
import { supabase } from "./lib/supabase";
import { mountAccount } from "./auth/account";

const app = document.querySelector<HTMLDivElement>("#app")!;
app.innerHTML = `
  <main class="shell">
    <header class="topbar">
      <a class="brand" href="./"><span class="brand-mark">M</span>
        <span><strong>Mirine Archive</strong><small>PHOTO ARCHIVE · V2</small></span>
      </a>
      <span class="status">V2 预览</span>
    </header>
    <div class="entry">
      <section class="hero">
        <p class="eyebrow">NOGIZAKA46 · 6TH GENERATION</p>
        <h1>乃木坂46<br/><em>六期生写真图鉴</em></h1>
        <p class="intro">这里是共创站的独立账号入口。旧版收藏仍保存在原浏览器中，尚未同步到新账号。</p>
        <a href="https://manutdgoal.github.io/mirine-namashashin/">浏览旧版图鉴 ↗</a>
      </section>
      <section id="account" aria-label="账号管理">正在读取账号状态…</section>
    </div>
  </main>`;
const panel = document.querySelector<HTMLElement>("#account")!;
if (supabase) mountAccount(panel, supabase);
else panel.textContent = "当前环境尚未配置账号服务。";
if (supabase) void gallery(supabase);
if(supabase) void catalog(supabase);
