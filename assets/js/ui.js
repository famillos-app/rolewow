// Shared header, footer, sign-in window and small helpers.
import {
  configured, onUser, signInGoogle, signInEmail, signUpEmail, resetPassword, signOut, friendlyError,
} from "./fb.js";
import { site } from "./config.js";

export const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function toast(msg) {
  let t = document.querySelector(".toast");
  if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.append(t); }
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove("show"), 2600);
}

export function renderChrome(active = "") {
  const header = document.createElement("header");
  header.className = "site-header";
  header.innerHTML = `
    <div class="wrap">
      <a class="logo" href="/" aria-label="RoleWow home"><img src="/assets/img/logo.png" srcset="/assets/img/logo.png 1x, /assets/img/logo@2x.png 2x" alt="RoleWow" width="168" height="34"></a>
      <button class="menu-btn" aria-label="Menu" aria-expanded="false">☰</button>
      <nav class="nav">
        <a href="/" class="${active === "jobs" ? "active" : ""}">Jobs</a>
        <a href="/interview.html" class="${active === "interview" ? "active" : ""}">AI mock interview</a>
        <a href="/courses.html" class="${active === "courses" ? "active" : ""}">Courses</a>
        <a href="/account.html" class="${active === "account" ? "active" : ""}" id="nav-account" hidden>My account</a>
        <button class="btn btn-primary btn-small" id="nav-signin">Sign in</button>
      </nav>
    </div>`;
  document.body.prepend(header);
  const menuBtn = header.querySelector(".menu-btn");
  menuBtn.addEventListener("click", () => {
    const nav = header.querySelector(".nav");
    nav.classList.toggle("open");
    menuBtn.setAttribute("aria-expanded", nav.classList.contains("open"));
  });

  const footer = document.createElement("footer");
  footer.className = "site-footer";
  footer.innerHTML = `
    <div class="wrap">
      <div><img class="foot-logo" src="/assets/img/logo@2x.png" alt="RoleWow" width="114" height="22"><a href="/privacy.html">Privacy</a><a href="/terms.html">Terms</a><a href="mailto:${site.contactEmail}">Contact</a></div>
      <div>© ${new Date().getFullYear()} ${esc(site.company)} · RoleWow lists jobs from employers' own career pages and partner boards. Some course links are affiliate links.</div>
    </div>`;
  document.body.append(footer);

  const signinBtn = header.querySelector("#nav-signin");
  const accountLink = header.querySelector("#nav-account");
  signinBtn.addEventListener("click", () => (signinBtn.dataset.state === "in" ? signOut().then(() => toast("Signed out")) : openAuth()));
  onUser((u) => {
    accountLink.hidden = !u;
    signinBtn.dataset.state = u ? "in" : "out";
    signinBtn.textContent = u ? "Sign out" : "Sign in";
    signinBtn.className = u ? "btn btn-ghost btn-small" : "btn btn-primary btn-small";
  });
}

let modal;
export function openAuth(reason = "") {
  if (!configured) { toast("Sign-in will work once Firebase is connected (README step 3)."); return; }
  if (!modal) {
    modal = document.createElement("div");
    modal.className = "modal-backdrop";
    modal.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <button class="close" aria-label="Close">×</button>
        <img src="/assets/img/icon-192.png" alt="" width="44" height="44" style="display:block;margin-bottom:8px"><h2 id="auth-title">Welcome to RoleWow</h2>
        <p class="hint" id="auth-reason"></p>
        <button class="btn btn-ghost google-btn" id="g-btn">
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
          Continue with Google</button>
        <div class="divider">or with email</div>
        <form id="auth-form">
          <div class="field" id="name-field" hidden><label for="a-name">Name</label><input id="a-name" type="text" autocomplete="name"></div>
          <div class="field"><label for="a-email">Email</label><input id="a-email" type="email" required autocomplete="email"></div>
          <div class="field"><label for="a-pass">Password</label><input id="a-pass" type="password" required minlength="6" autocomplete="current-password"></div>
          <p class="error" id="a-err" hidden></p>
          <button class="btn btn-primary" style="width:100%" id="a-submit">Sign in</button>
        </form>
        <p class="hint" style="margin-top:12px;display:flex;justify-content:space-between">
          <button class="link-btn" id="a-toggle">New here? Create an account</button>
          <button class="link-btn" id="a-reset">Forgot password?</button>
        </p>
      </div>`;
    document.body.append(modal);
    let mode = "in";
    const $ = (s) => modal.querySelector(s);
    const err = $("#a-err");
    const close = () => modal.classList.remove("open");
    const done = () => { close(); toast("You're signed in"); };
    const fail = (e) => { err.hidden = false; err.textContent = friendlyError(e); };
    $(".close").onclick = close;
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    $("#g-btn").onclick = () => signInGoogle().then(done, fail);
    $("#a-toggle").onclick = () => {
      mode = mode === "in" ? "up" : "in";
      $("#name-field").hidden = mode === "in";
      $("#a-submit").textContent = mode === "in" ? "Sign in" : "Create account";
      $("#a-toggle").textContent = mode === "in" ? "New here? Create an account" : "Have an account? Sign in";
      $("#a-pass").autocomplete = mode === "in" ? "current-password" : "new-password";
      err.hidden = true;
    };
    $("#a-reset").onclick = () => {
      const email = $("#a-email").value.trim();
      if (!email) { fail({ message: "Type your email above first." }); return; }
      resetPassword(email).then(() => { err.hidden = true; toast("Password reset email sent"); }, fail);
    };
    $("#auth-form").onsubmit = (e) => {
      e.preventDefault();
      err.hidden = true;
      const email = $("#a-email").value.trim(), pass = $("#a-pass").value;
      const p = mode === "in" ? signInEmail(email, pass) : signUpEmail($("#a-name").value.trim(), email, pass);
      p.then(done, fail);
    };
  }
  modal.querySelector("#auth-reason").textContent = reason || "Save jobs, get weekly matches and practise interviews.";
  modal.classList.add("open");
  setTimeout(() => modal.querySelector("#a-email").focus(), 50);
}

export function initials(name = "") {
  const parts = String(name).replace(/[^\p{L}\p{N} ]/gu, "").trim().split(/\s+/);
  return ((parts[0]?.[0] || "?") + (parts[1]?.[0] || "")).toUpperCase();
}

export function timeAgo(iso) {
  if (!iso) return "";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  if (Number.isNaN(days)) return "";
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days}d ago`;
  const m = Math.floor(days / 30);
  return `${m}mo ago`;
}
