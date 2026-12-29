// Jobs page: loads data/jobs.json, filters, saves, newsletter signup, course upsell.
import { renderChrome, esc, toast, openAuth, initials, timeAgo } from "./ui.js";
import { configured, onUser, track, subscribe, db, doc, getDoc, updateDoc, currentUser } from "./fb.js";
import { CATEGORIES, REGIONS } from "./config.js";
import { loadCourses, findCourse, goLink } from "./courses.js";
import { applied, practised, onApplyClick, daysAgo, interviewUrl } from "./apply.js";

renderChrome("jobs");

const PAGE = 30;
const $ = (s) => document.querySelector(s);
const state = { jobs: [], courses: {}, shown: PAGE, saved: new Set(), updatedAt: null, applied: applied(), practised: practised() };

// ---- URL <-> filters (so searches can be shared and linked from emails) ----
const params = new URLSearchParams(location.search);
for (const [k, v] of Object.entries(CATEGORIES)) $("#f-cat").insertAdjacentHTML("beforeend", `<option value="${k}">${v}</option>`);
for (const [k, v] of Object.entries(REGIONS)) $("#f-region").insertAdjacentHTML("beforeend", `<option value="${k}">${v}</option>`);
$("#f-q").value = params.get("q") || "";
$("#f-cat").value = params.get("cat") || "";
$("#f-region").value = params.get("region") || "";

// ---- Newsletter signup chips ----
const chosen = new Set();
for (const [k, v] of Object.entries(CATEGORIES)) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "chip"; b.textContent = v; b.setAttribute("aria-pressed", "false");
  b.onclick = () => { chosen.has(k) ? chosen.delete(k) : chosen.add(k); b.setAttribute("aria-pressed", chosen.has(k)); };
  $("#sub-cats").append(b);
}
$("#sub-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.submitter || $("#sub-form button");
  btn.disabled = true;
  try {
    const region = $("#f-region").value;
    await subscribe($("#sub-email").value, [...chosen], region ? [region] : [], "home");
    $("#sub-msg").className = "ok";
    $("#sub-msg").textContent = "You're in! Your first email arrives next Monday.";
    $("#sub-email").value = "";
  } catch (err) {
    $("#sub-msg").className = "error";
    $("#sub-msg").textContent = err.message.includes("connected") ? err.message : "Couldn't sign you up. Check the email and try again.";
  } finally { btn.disabled = false; }
});

// ---- Load data ----
async function load() {
  try {
    const [jobsRes, courses] = await Promise.all([fetch("/data/jobs.json", { cache: "no-cache" }), loadCourses()]);
    const data = await jobsRes.json();
    state.jobs = data.jobs || [];
    state.updatedAt = data.updatedAt;
    state.courses = courses;
  } catch (e) {
    state.jobs = [];
  }
  const companies = new Set(state.jobs.map((j) => j.company)).size;
  const newCount = state.jobs.filter((j) => isNew(j)).length;
  $("#stats").innerHTML = state.jobs.length
    ? `<span><b>${state.jobs.length.toLocaleString()}</b> open roles</span><span><b>${companies}</b> companies</span><span><b>${newCount}</b> new this week</span>`
    : "";
  if (state.updatedAt) $("#updated").textContent = `Updated ${new Date(state.updatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
  render();
}

const isNew = (j) => state.updatedAt && j.firstSeen === state.updatedAt.slice(0, 10);

function filtered() {
  const q = $("#f-q").value.trim().toLowerCase();
  const cat = $("#f-cat").value, region = $("#f-region").value;
  const pay = $("#f-pay").checked, high = $("#f-high").checked, top = $("#f-top").checked, fresh = $("#f-new").checked;
  let list = state.jobs.filter((j) =>
    (!cat || j.category === cat) &&
    (!region || j.regions.includes(region)) &&
    (!pay || j.salary) &&
    (!high || j.salaryUsd >= 100000) &&
    (!top || j.topCompany) &&
    (!fresh || isNew(j)) &&
    (!q || `${j.title} ${j.company} ${j.location}`.toLowerCase().includes(q)));
  const sort = $("#f-sort").value;
  if (sort === "new") list = [...list].sort((a, b) => String(b.posted || b.firstSeen).localeCompare(String(a.posted || a.firstSeen)));
  if (sort === "pay") list = [...list].sort((a, b) => b.salaryUsd - a.salaryUsd);
  return list;
}

function jobCard(j) {
  const page = `/job.html?id=${encodeURIComponent(j.id)}`;
  const course = findCourse(state.courses, j.course) || (state.courses.courses?.[j.category] || [])[0];
  const app = state.applied[j.id];
  const prepped = state.practised[j.id];
  return `
  <article class="job${app ? " applied" : ""}">
    <div class="logo-badge" aria-hidden="true">${esc(initials(j.company))}</div>
    <div>
      <h3><a href="${page}">${esc(j.title)}</a></h3>
      <div class="meta">${esc(j.company)} · ${esc(j.location)}${j.type ? ` · ${esc(j.type)}` : ""}</div>
      ${j.summary && !app ? `<p class="summary">${esc(j.summary)}</p>` : ""}
      <div class="tags">
        ${j.salary ? `<span class="tag salary">${esc(j.salary)}</span>` : ""}
        ${app ? `<span class="tag new">✓ Applied ${daysAgo(app.at)}</span>` : `<span class="tag">${esc(CATEGORIES[j.category] || "")}</span>`}
        ${j.topCompany ? `<span class="tag top">Top company</span>` : ""}
        ${!app && isNew(j) ? `<span class="tag new">New</span>` : ""}
        ${!app && j.posted ? `<span class="tag">${timeAgo(j.posted)}</span>` : ""}
      </div>
      ${app && !prepped ? `
      <div class="prep-nudge">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#007a41" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
        You haven't practised for this interview yet. 15 minutes now can make the real one easier.
      </div>` : `
      <div class="extras">
        <a href="${interviewUrl(j)}" data-track="interview_cta" data-item="${esc(j.id)}">🎤 Practise this interview</a>
        ${course ? `<a href="${goLink(course.id, j.id)}" target="_blank" rel="noopener" title="${esc(course.title)}">📘 Course: ${esc(course.title.length > 42 ? course.title.slice(0, 40) + "…" : course.title)}</a>` : ""}
        ${j.source === "company" ? "" : j.source === "Adzuna"
          ? `<span class="via">Jobs by <a href="https://www.adzuna.com" target="_blank" rel="noopener">Adzuna</a></span>`
          : j.sourceUrl ? `<span class="via">via <a href="${esc(j.sourceUrl)}" target="_blank" rel="noopener">${esc(j.source)}</a></span>`
          : `<span class="via">via ${esc(j.source)}</span>`}
      </div>`}
    </div>
    <div class="actions">
      ${app
        ? `<a class="btn btn-green btn-small" href="${interviewUrl(j)}" data-track="interview_cta" data-item="list-prep|${esc(j.id)}">Prep for interview</a>
           <a class="btn btn-ghost btn-small" href="${page}">View job</a>`
        : `<a class="btn btn-primary btn-small" href="${esc(j.url)}" target="_blank" rel="noopener nofollow" data-apply="${esc(j.id)}">Apply</a>
           <button class="btn btn-ghost btn-small save-btn" data-save="${esc(j.id)}" aria-pressed="${state.saved.has(j.id)}">${state.saved.has(j.id) ? "✓ Saved" : "Save"}</button>`}
    </div>
  </article>`;
}

function renderCourses() {
  const cat = $("#f-cat").value || "social";
  const list = (state.courses.courses?.[cat] || []).slice(0, 3);
  $("#course-title").textContent = `Courses for ${CATEGORIES[cat]} roles`;
  $("#course-list").innerHTML = list.map((c) => `
    <a class="course" href="${goLink(c.id, "sidebar")}" target="_blank" rel="noopener">
      <b>${esc(c.title)}</b><small>${esc(c.provider)} · affiliate link</small></a>`).join("");
}

function render() {
  const list = filtered();
  $("#count").textContent = state.jobs.length
    ? `${list.length.toLocaleString()} job${list.length === 1 ? "" : "s"}`
    : "";
  $("#jobs").innerHTML = list.length
    ? list.slice(0, state.shown).map(jobCard).join("")
    : `<div class="empty">${state.jobs.length ? "No jobs match those filters yet. Try removing one." : "Jobs are on their way. The first weekly refresh hasn't run yet."}</div>`;
  $("#more").hidden = list.length <= state.shown;
  renderCourses();
}

function syncUrl() {
  const p = new URLSearchParams();
  if ($("#f-q").value.trim()) p.set("q", $("#f-q").value.trim());
  if ($("#f-cat").value) p.set("cat", $("#f-cat").value);
  if ($("#f-region").value) p.set("region", $("#f-region").value);
  history.replaceState(null, "", p.toString() ? `?${p}` : location.pathname);
}

let debounce;
$("#f-q").addEventListener("input", () => { clearTimeout(debounce); debounce = setTimeout(() => { state.shown = PAGE; syncUrl(); render(); }, 150); });
for (const id of ["#f-cat", "#f-region", "#f-sort", "#f-pay", "#f-high", "#f-top", "#f-new"]) {
  $(id).addEventListener("change", () => { state.shown = PAGE; syncUrl(); render(); });
}
$("#more").addEventListener("click", () => { state.shown += PAGE; render(); });

// ---- Clicks: apply tracking, interview CTA tracking, save ----
document.addEventListener("click", async (e) => {
  const apply = e.target.closest("[data-apply]");
  if (apply) { const j = state.jobs.find((x) => x.id === apply.dataset.apply); if (j) onApplyClick(j); }
  const cta = e.target.closest("[data-track]");
  if (cta) track(cta.dataset.track, cta.dataset.item || "");
  const save = e.target.closest("[data-save]");
  if (save) {
    if (!currentUser) { openAuth("Sign in to save jobs and see them on any device."); return; }
    const id = save.dataset.save;
    state.saved.has(id) ? state.saved.delete(id) : state.saved.add(id);
    save.setAttribute("aria-pressed", state.saved.has(id));
    save.textContent = state.saved.has(id) ? "✓ Saved" : "Save";
    try { await updateDoc(doc(db, "users", currentUser.uid), { saved: [...state.saved].slice(-300) }); }
    catch { toast("Couldn't save. Please try again."); }
  }
});

onUser(async (u) => {
  state.saved = new Set();
  if (u && configured) {
    try {
      const snap = await getDoc(doc(db, "users", u.uid));
      state.saved = new Set(snap.data()?.saved || []);
      if (!$("#sub-email").value) $("#sub-email").value = u.email || "";
    } catch {}
  }
  if (state.jobs.length) render();
});

document.addEventListener("rw:applied-changed", () => { state.applied = applied(); state.practised = practised(); if (state.jobs.length) render(); });

load();
