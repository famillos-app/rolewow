// One job's page: details, Apply, course box ("less than a day's pay"), skills to
// build, interview prep, and the prep prompt after applying.
import { renderChrome, esc, toast, openAuth, initials, timeAgo } from "./ui.js";
import { configured, currentUser, onUser, track, db, doc, getDoc, setDoc } from "./fb.js";
import { CATEGORIES, interview } from "./config.js";
import { loadCourses, allCourses, findCourse, goLink } from "./courses.js";
import { onApplyClick, openPrepPrompt, applied, daysAgo, interviewUrl, topOfRange, showsDayPay } from "./apply.js";

renderChrome("jobs");
const root = document.getElementById("job-root");
const id = new URLSearchParams(location.search).get("id");

// Best courses for this job: score every course's keywords against the title and summary.
function skillCourses(job, data) {
  const text = `${job.title} ${job.summary || ""}`.toLowerCase();
  const scored = allCourses(data).map((c) => ({
    c,
    s: (c.keywords || []).reduce((n, k) => n + (text.includes(k.toLowerCase()) ? k.length : 0), 0)
      + (c.category === job.category ? 2 : 0) + (c.id === job.course ? 100 : 0),
  }));
  return scored.filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.c).slice(0, 3);
}

const micIcon = (color = "#00a859", size = 16) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`;

async function render() {
  let data, courses;
  try {
    [data, courses] = await Promise.all([fetch("/data/jobs.json", { cache: "no-cache" }).then((r) => r.json()), loadCourses()]);
  } catch { root.innerHTML = `<div class="empty">Couldn't load this job. <a href="/">See all jobs</a></div>`; return; }
  const job = (data.jobs || []).find((j) => j.id === id);
  if (!job) {
    root.innerHTML = `<div class="empty"><h2 style="margin-top:0">This job has closed</h2><p>It's no longer on the employer's site. <a href="/">See the latest jobs</a></p></div>`;
    return;
  }

  document.title = `${job.title} at ${job.company} — RoleWow`;
  document.querySelector('meta[name="description"]').content = `${job.title} at ${job.company}, ${job.location}${job.salary ? `, ${job.salary}` : ""}. Apply and prep for the interview on RoleWow.`;
  let canon = document.querySelector('link[rel="canonical"]');
  if (!canon) { canon = document.createElement("link"); canon.rel = "canonical"; document.head.append(canon); }
  canon.href = `https://rolewow.com/job.html?id=${encodeURIComponent(job.id)}`;
  document.getElementById("crumb").textContent = `· ${CATEGORIES[job.category] || ""} · ${job.location}`;

  const best = findCourse(courses, job.course);
  const skills = skillCourses(job, courses);
  const app = applied()[job.id];
  const employerSite = job.source === "company" ? `${job.company}'s site` : (job.source || "the employer's site");
  const sourceNote = job.source === "company" ? `the full description on ${esc(job.company)}'s careers page`
    : job.source === "Adzuna" ? `the full ad (Jobs by <a href="https://www.adzuna.com" target="_blank" rel="noopener">Adzuna</a>)`
    : `the full ad via ${esc(job.source)}`;

  const invest = best ? `
    <section class="invest o2">
      <div class="invest-eyebrow">Invest in yourself</div>
      <h2>${showsDayPay(job)
        ? `This role pays up to ${esc(topOfRange(job.salary))}. Getting skilled up costs less than a day's pay.`
        : `Stand out from other applicants with the right skills.`}</h2>
      <p>A key skill for this role is ${esc((best.skill || "").toLowerCase())}. A certificate on your CV and LinkedIn helps you stand out on the shortlist.</p>
      <div class="invest-card">
        <div class="hint" style="font-size:12px">Best match for this job</div>
        <b>${esc(best.title)}</b>
        <div class="hint" style="font-size:13px">${esc(best.provider)}</div>
        <a class="btn btn-green" style="width:100%;margin-top:12px" href="${goLink(best.id, "job-" + job.id)}" target="_blank" rel="noopener">See the course ↗</a>
      </div>
      <p class="invest-note">Affiliate link: RoleWow may earn a commission at no extra cost to you.</p>
    </section>` : "";

  root.innerHTML = `
  <div class="job-layout">
    <div class="job-main">
      <section class="card o1">
        <div class="job-head">
          <div class="logo-badge big" aria-hidden="true">${esc(initials(job.company))}</div>
          <div>
            <h1>${esc(job.title)}</h1>
            <p class="hint" style="font-size:16px;margin:6px 0 0">${esc(job.company)} · ${esc(job.location)}${job.type ? ` · ${esc(job.type)}` : ""}</p>
            <div class="tags">
              ${job.salary ? `<span class="tag salary">${esc(job.salary)}</span>` : ""}
              <span class="tag">${esc(CATEGORIES[job.category] || "")}</span>
              ${job.topCompany ? `<span class="tag top">Top company</span>` : ""}
              ${job.posted ? `<span class="tag">Posted ${timeAgo(job.posted)}</span>` : ""}
              ${app ? `<span class="tag new">✓ Applied ${daysAgo(app.at)}</span>` : ""}
            </div>
          </div>
        </div>
        <div class="job-actions">
          <a class="btn btn-primary" id="apply" href="${esc(job.url)}" target="_blank" rel="noopener nofollow">Apply on ${esc(employerSite)} ↗</a>
          <button class="btn btn-ghost" id="save">Save</button>
          <a class="btn btn-ghost" href="${interviewUrl(job)}" data-track="practise">${micIcon()} Practise this interview</a>
        </div>
      </section>

      <section class="card prose-sm o3">
        <h2>About the role</h2>
        <p>${esc(job.summary || "The employer hasn't shared a summary.")}</p>
        <p class="hint" style="font-size:13px">Summary from the employer's ad. Read ${sourceNote} when you click Apply.</p>
      </section>

      ${skills.length ? `
      <section class="card o4">
        <h2 style="font-size:19px;margin:0 0 4px">Skills to build for this role</h2>
        <p class="hint" style="margin:0 0 16px">Fill a gap before you apply, and mention it in your application.</p>
        <div class="skill-grid">
          ${skills.map((c) => `
            <a class="skill" href="${goLink(c.id, "job-" + job.id)}" target="_blank" rel="noopener">
              <span class="skill-name">${esc(c.skill || "")}</span>
              <b>${esc(c.title)}</b>
              <span class="hint" style="font-size:13px">${esc(c.provider)}</span>
            </a>`).join("")}
        </div>
      </section>` : ""}
    </div>

    <aside class="job-side">
      ${invest}
      <section class="panel o5">
        <div style="display:flex;gap:12px;align-items:center">
          <span class="icon-tile">${micIcon("#007a41", 20)}</span>
          <h2 style="margin:0;font-size:18px">Interview prep for this job</h2>
        </div>
        <p style="margin:10px 0 14px">${interview.questions} questions written for a ${esc(job.title)}${job.company ? ` at ${esc(job.company)}` : ""}, then a score and a stronger example answer. Free.</p>
        <a class="btn btn-primary" style="width:100%" href="${interviewUrl(job)}" data-track="prep-box">Start AI mock interview</a>
        <button class="link-btn" id="remind" style="display:block;margin:12px auto 0;font-weight:600">${app ? "Set an interview prep reminder" : "Already applied? Set a prep reminder"}</button>
      </section>
      <section class="panel o6">
        <span class="soon">Coming soon</span>
        <h2 style="margin:4px 0 6px;font-size:17px">Practise with a real interviewer</h2>
        <p>People who hire for ${esc((CATEGORIES[job.category] || "these").toLowerCase())} roles at top companies.</p>
        <a href="/interview.html#human" style="font-weight:600;font-size:14px">Join the waitlist →</a>
      </section>
    </aside>
  </div>`;

  // Apply → mark applied, then show the prep prompt when they come back.
  document.getElementById("apply").addEventListener("click", () => onApplyClick(job));
  document.getElementById("remind").addEventListener("click", () => openPrepPrompt(job));
  root.querySelectorAll("[data-track]").forEach((a) => a.addEventListener("click", () => track("interview_cta", `${a.dataset.track}|${job.id}`)));

  // Save
  const saveBtn = document.getElementById("save");
  let saved = new Set();
  const paint = () => { saveBtn.textContent = saved.has(job.id) ? "✓ Saved" : "Save"; saveBtn.setAttribute("aria-pressed", saved.has(job.id)); };
  onUser(async (u) => {
    saved = new Set();
    if (u && configured) { try { saved = new Set((await getDoc(doc(db, "users", u.uid))).data()?.saved || []); } catch {} }
    paint();
  });
  saveBtn.addEventListener("click", async () => {
    if (!currentUser) { openAuth("Sign in to save jobs and see them on any device."); return; }
    saved.has(job.id) ? saved.delete(job.id) : saved.add(job.id);
    paint();
    try { await setDoc(doc(db, "users", currentUser.uid), { saved: [...saved].slice(-300) }, { merge: true }); }
    catch { toast("Couldn't save. Please try again."); }
  });
}

render();
