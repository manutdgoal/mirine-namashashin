import "./styles.css";
import { isBackendConfigured } from "./lib/env";

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("Missing #app root");

app.innerHTML = `
  <main class="shell">
    <header class="topbar">
      <a class="brand" href="./" aria-label="Mirine Archive home">
        <span class="brand-mark">M</span>
        <span><strong>Mirine Archive</strong><small>PHOTO ARCHIVE · V2</small></span>
      </a>
      <span class="status">FOUNDATION PREVIEW</span>
    </header>
    <section class="hero">
      <p class="eyebrow">NOGIZAKA46 · PHOTO ARCHIVE</p>
      <h1>一个更可靠的<br /><em>生写真档案库。</em></h1>
      <p class="intro">V2 工程骨架已经建立。旧版图鉴保持独立运行；新版本将逐步接入独立账号、数据库、投稿审核与图片存储。</p>
      <div class="notice ${isBackendConfigured ? "configured" : ""}">
        <span class="notice-dot"></span>
        ${isBackendConfigured ? "Supabase 配置已提供，认证模块待接入。" : "后端尚未配置：当前为安全的静态预览，不会伪装成已登录状态。"}
      </div>
    </section>
    <section class="grid">
      <article><span>01</span><h2>Archive</h2><p>成员、系列与照片数据独立管理。</p><small>DATA · CATALOG</small></article>
      <article><span>02</span><h2>Account</h2><p>邮箱注册、验证、登录与个人资料。</p><small>AUTH · PROFILE</small></article>
      <article><span>03</span><h2>Community</h2><p>公开投稿、审核队列与发布记录。</p><small>SUBMISSION · REVIEW</small></article>
    </section>
    <footer>V2 foundation · Legacy production site is unchanged.</footer>
  </main>
`;