// Applications: remembers which jobs someone applied for, shows the
// "Application sent? Now prep for the interview" prompt when they come back from
// the employer's site, and handles reminders (email or calendar).
import { esc, toast, openAuth } from "./ui.js";
import { configured, currentUser, onUser, db, doc, getDoc, setDoc, addDoc, collection, serverTimestamp, track } from "./fb.js";
import { loadCourses, findCourse, goLink } from "./courses.js";

const KEY = "rw_applied";        // { jobId: {at, title, company, url, course, category} }
const PRACTISED = "rw_practised"; // { jobId: date }

const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || "{}"); } catch { return {}; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

export const applied = () => read(KEY);
export const practised = () => read(PRACTISED);
export const interviewUrl = (j) =>
  `/interview.html?role=${encodeURIComponent(j.title)}&company=${encodeURIComponent(j.company)}&cat=${j.category || ""}&job=${encodeURIComponent(j.id)}`;

export function markPractised(jobId) {
  if (!jobId) return;
  const p = practised(); p[jobId] = new Date().toISOString(); write(PRACTISED, p);
  syncUp({ practised: p });
}

async function syncUp(fields) {
  if (!configured || !currentUser) return;
  try { await setDoc(doc(db, "users", currentUser.uid), fields, { merge: true }); } catch {}
}

// Merge applications saved on this device with those saved in the account.
onUser(async (u) => {
  if (!u || !configured) return;
  try {
    const d = (await getDoc(doc(db, "users", u.uid))).data() || {};
    const a = { ...(d.applied || {}), ...applied() };
    const p = { ...(d.practised || {}), ...practised() };
    write(KEY, a); write(PRACTISED, p);
    await setDoc(doc(db, "users", u.uid), { applied: a, practised: p }, { merge: true });
    document.dispatchEvent(new CustomEvent("rw:applied-changed"));
  } catch {}
});

export function daysAgo(iso) {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
}

// Call when someone clicks Apply. The employer's site opens in a new tab (normal link);
// we show the prep prompt as soon as they come back to RoleWow.
export function onApplyClick(job) {
  track("apply", job.id, job.category);
  const a = applied();
  a[job.id] = { at: new Date().toISOString(), title: job.title, company: job.company, url: job.url, course: job.course || "", category: job.category };
  write(KEY, a);
  syncUp({ applied: a });
  document.dispatchEvent(new CustomEvent("rw:applied-changed"));
  const show = () => { if (document.visibilityState === "visible") { document.removeEventListener("visibilitychange", show); setTimeout(() => openPrepPrompt(job), 300); } };
  document.addEventListener("visibilitychange", show);
  // If the browser opened the employer in the same tab, the prompt shows on their next visit.
}

// ---- The prompt -------------------------------------------------------------
let modal;
export async function openPrepPrompt(job) {
  const courses = await loadCourses();
  const course = findCourse(courses, job.course);
  if (!modal) {
    modal = document.createElement("div");
    modal.className = "modal-backdrop";
    document.body.append(modal);
    modal.addEventListener("click", (e) => { if (e.target === modal) modal.classList.remove("open"); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") modal.classList.remove("open"); });
  }
  const done = practised()[job.id];
  modal.innerHTML = `
    <div class="modal prep" role="dialog" aria-modal="true" aria-labelledby="prep-title">
      <button class="close" aria-label="Close">×</button>
      <div class="prep-eyebrow"><img src="/assets/img/mark.png" alt="" width="30" height="24"> Application sent?</div>
      <h2 id="prep-title">Nice one. Now get ready for the interview.</h2>
      <p class="hint" style="font-size:15px;margin:0 0 18px">${esc(job.title)} · ${esc(job.company)}. You could hear back any day, so the best time to practise is now, while the job is fresh in your mind.</p>
      <a class="btn btn-primary" style="width:100%;padding:14px" href="${interviewUrl(job)}" data-prep="interview">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#00a859" stroke-width="2.2" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>
        Start AI mock interview for this job</a>
      <div class="prep-row">
        <button class="btn btn-ghost" data-prep="remind">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 6h16v12H4z"/><path d="m4 7 8 6 8-6"/></svg>Remind me in 3 days</button>
        <button class="btn btn-ghost" data-prep="calendar">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>Add prep to my calendar</button>
      </div>
      <form class="prep-email" hidden>
        <label for="prep-email">Where should we send the reminder?</label>
        <div style="display:flex;gap:8px"><input type="email" id="prep-email" required placeholder="you@email.com"><button class="btn btn-primary">Set reminder</button></div>
      </form>
      <p class="ok" data-prep-msg hidden></p>
      <div class="prep-list">
        <b>Your prep checklist</b>
        <label><input type="checkbox" checked><span>Applied on ${esc(job.company)}'s site</span></label>
        <label><input type="checkbox" ${done ? "checked" : ""}><span>Do one AI mock interview (15 min)</span></label>
        ${course ? `<label><input type="checkbox"><span>Brush up a key skill: ${esc(course.skill || course.title)} · <a href="${goLink(course.id, "prep-" + job.id)}" target="_blank" rel="noopener">matched course</a></span></label>` : ""}
      </div>
      <div class="prep-foot">
        <button class="link-btn" data-prep="undo" style="color:var(--muted)">I didn't apply yet</button>
        <a href="/account.html#applications" style="color:var(--muted)">Track it in My applications →</a>
      </div>
    </div>`;
  const $ = (s) => modal.querySelector(s);
  $(".close").onclick = () => modal.classList.remove("open");
  $('[data-prep="interview"]').onclick = () => track("interview_cta", `prep-prompt|${job.id}`);
  $('[data-prep="calendar"]').onclick = () => { downloadIcs(job); track("interview_cta", `calendar|${job.id}`); };
  $('[data-prep="remind"]').onclick = () => {
    if (currentUser?.email) return setReminder(job, currentUser.email);
    $(".prep-email").hidden = false; $("#prep-email").focus();
  };
  $(".prep-email").onsubmit = (e) => { e.preventDefault(); setReminder(job, $("#prep-email").value.trim()); };
  $('[data-prep="undo"]').onclick = () => {
    const a = applied(); delete a[job.id]; write(KEY, a); syncUp({ applied: a });
    document.dispatchEvent(new CustomEvent("rw:applied-changed"));
    modal.classList.remove("open");
  };
  modal.classList.add("open");
}

async function setReminder(job, email) {
  const msg = modal.querySelector("[data-prep-msg]");
  if (!configured) { toast("Reminders will work once Firebase is connected."); return; }
  try {
    await addDoc(collection(db, "reminders"), {
      email: email.toLowerCase(), jobId: job.id, title: String(job.title).slice(0, 200), company: String(job.company).slice(0, 120),
      category: job.category || "", course: job.course || "",
      sendAfter: new Date(Date.now() + 3 * 864e5), createdAt: serverTimestamp(),
      ...(currentUser ? { uid: currentUser.uid } : {}),
    });
    track("interview_cta", `reminder|${job.id}`);
    modal.querySelector(".prep-email").hidden = true;
    msg.hidden = false; msg.className = "ok";
    msg.textContent = `Done. We'll email ${email} in 3 days with a link to practise.`;
  } catch {
    msg.hidden = false; msg.className = "error";
    msg.textContent = "Couldn't set the reminder. Check the email and try again.";
  }
}

// A calendar file (.ics) that opens in Google Calendar, Outlook or Apple Calendar.
function downloadIcs(job) {
  const start = new Date(Date.now() + 2 * 864e5);
  start.setHours(18, 0, 0, 0);
  const end = new Date(start.getTime() + 30 * 60000);
  const f = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const url = `https://rolewow.com${interviewUrl(job)}`;
  const clean = (s) => String(s).replace(/[,;\\]/g, " ").replace(/\n/g, " ");
  const ics = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//RoleWow//Interview prep//EN", "BEGIN:VEVENT",
    `UID:${Date.now()}-${Math.random().toString(36).slice(2)}@rolewow.com`, `DTSTAMP:${f(new Date())}`,
    `DTSTART:${f(start)}`, `DTEND:${f(end)}`,
    `SUMMARY:Interview prep: ${clean(job.title)} at ${clean(job.company)}`,
    `DESCRIPTION:Practise with a free AI mock interview for this job: ${url}`, `URL:${url}`,
    "BEGIN:VALARM", "TRIGGER:-PT15M", "ACTION:DISPLAY", "DESCRIPTION:Interview prep", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  a.download = "RoleWow interview prep.ics";
  document.body.append(a); a.click(); a.remove();
  toast("Calendar file downloaded. Open it to add the prep session.");
}

// Salary helpers for the "less than a day's pay" message.
export function topOfRange(salaryText = "") {
  const parts = String(salaryText).split(/–|-/);
  return (parts[parts.length - 1] || "").trim();
}
// Only say "less than a day's pay" where a day's pay is clearly more than a typical course.
export const showsDayPay = (j) => j.salary && j.salaryUsd >= 45000;
