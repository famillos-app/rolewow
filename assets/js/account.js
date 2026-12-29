import { renderChrome, esc, toast, openAuth } from "./ui.js";
import { auth, db, onUser, signOut, doc, getDoc, setDoc, updateDoc, collection, serverTimestamp, friendlyError } from "./fb.js";
import { getDocs, query, orderBy, limit, deleteDoc } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { deleteUser } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { CATEGORIES, REGIONS } from "./config.js";
import { loadCourses, findCourse, goLink } from "./courses.js";
import { applied, practised, daysAgo, interviewUrl } from "./apply.js";

renderChrome("account");
const $ = (s) => document.querySelector(s);
$("#signin").onclick = () => openAuth();
$("#out").onclick = () => signOut().then(() => (location.href = "/"));

function chipGroup(el, options, selected) {
  el.innerHTML = "";
  for (const [k, v] of Object.entries(options)) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "chip"; b.textContent = v; b.dataset.key = k;
    b.setAttribute("aria-pressed", selected.includes(k));
    b.onclick = () => b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true");
    el.append(b);
  }
}
const picked = (el) => [...el.querySelectorAll('[aria-pressed="true"]')].map((b) => b.dataset.key);

onUser(async (u) => {
  $("#signed-out").hidden = !!u;
  $("#signed-in").hidden = !u;
  if (!u) return;
  $("#hello").textContent = u.displayName ? `Hi ${u.displayName.split(" ")[0]}` : "My account";
  $("#who").textContent = `Signed in as ${u.email}`;

  // Newsletter preferences (document id = user id)
  let sub = {};
  try { sub = (await getDoc(doc(db, "subscribers", u.uid))).data() || {}; } catch {}
  $("#p-on").checked = sub.active ?? false;
  chipGroup($("#p-cats"), CATEGORIES, sub.categories || []);
  chipGroup($("#p-regions"), REGIONS, sub.regions || []);
  $("#prefs").onsubmit = async (e) => {
    e.preventDefault();
    const active = $("#p-on").checked;
    const data = { email: u.email, uid: u.uid, categories: picked($("#p-cats")), regions: picked($("#p-regions")), active, source: "account" };
    try {
      // A fresh signup date tells the weekly job this person (re)subscribed.
      if (!sub.email && !active) { $("#p-msg").textContent = " Saved"; return; }
      if (active && !sub.active) data.createdAt = serverTimestamp();
      await setDoc(doc(db, "subscribers", u.uid), data, { merge: true });
      sub = { ...sub, ...data, active };
      $("#p-msg").textContent = " Saved";
    } catch (err) { $("#p-msg").textContent = " " + friendlyError(err); }
  };

  // Applications (saved on this device and in the account)
  const drawApps = () => {
    const a = applied(), p = practised();
    const list = Object.entries(a).sort((x, y) => String(y[1].at).localeCompare(String(x[1].at)));
    $("#apps").innerHTML = list.length
      ? list.map(([id, j]) => `<li><span><b>${esc(j.title)}</b><br><span class="hint">${esc(j.company)} · applied ${daysAgo(j.at)}${p[id] ? " · practised ✓" : ""}</span></span>
          <a class="btn ${p[id] ? "btn-ghost" : "btn-green"} btn-small" href="${interviewUrl({ id, ...j })}">${p[id] ? "Practise again" : "Prep for interview"}</a></li>`).join("")
      : `<li class="hint">No applications yet. When you click Apply on a job, it shows here.</li>`;
  };
  drawApps();
  document.addEventListener("rw:applied-changed", drawApps);

  // Saved jobs, matched against this week's list
  try {
    const user = (await getDoc(doc(db, "users", u.uid))).data() || {};
    const ids = new Set(user.saved || []);
    const jobs = ids.size ? ((await (await fetch("/data/jobs.json")).json()).jobs || []).filter((j) => ids.has(j.id)) : [];
    $("#saved").innerHTML = jobs.length
      ? jobs.map((j) => `<li><span><b>${esc(j.title)}</b><br><span class="hint">${esc(j.company)} · ${esc(j.location)}</span></span><a class="btn btn-primary btn-small" href="${esc(j.url)}" target="_blank" rel="noopener nofollow">Apply</a></li>`).join("")
      : `<li class="hint">${ids.size ? "Your saved jobs have closed. Find new ones on the jobs page." : "No saved jobs yet. Tap Save on any job."}</li>`;
    const cdata = await loadCourses();
    const cs = (user.savedCourses || []).map((id) => findCourse(cdata, id)).filter(Boolean);
    $("#saved-courses").innerHTML = cs.length
      ? cs.map((c) => `<li><span><b>${esc(c.title)}</b><br><span class="hint">${esc(c.provider)}</span></span><a class="btn btn-ghost btn-small" href="${goLink(c.id, "account")}" target="_blank" rel="noopener">Open</a></li>`).join("")
      : `<li class="hint">No saved courses yet. <a href="/courses.html">Browse courses</a></li>`;
  } catch { $("#saved").innerHTML = `<li class="hint">Couldn't load saved jobs.</li>`; }

  // Interview history
  try {
    const snap = await getDocs(query(collection(db, "users", u.uid, "interviews"), orderBy("createdAt", "desc"), limit(20)));
    const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    $("#interviews").innerHTML = items.length
      ? items.map((it, i) => {
          const score = (it.feedback || "").match(/Overall score:\s*(\d+(?:\.\d)?)\s*\/\s*10/i)?.[1];
          const when = it.createdAt?.toDate ? it.createdAt.toDate().toLocaleDateString() : "";
          return `<li><span><b>${esc(it.role)}</b>${it.company ? ` · ${esc(it.company)}` : ""}<br><span class="hint">${when}${score ? ` · ${score}/10` : ""}</span></span><button class="btn btn-ghost btn-small" data-fb="${i}">View</button></li>`;
        }).join("")
      : `<li class="hint">No mock interviews yet.</li>`;
    $("#interviews").onclick = (e) => {
      const b = e.target.closest("[data-fb]");
      if (!b) return;
      const it = items[+b.dataset.fb];
      $("#fb-title").textContent = `${it.role}${it.company ? " · " + it.company : ""}`;
      $("#fb-body").textContent = it.feedback || "No feedback saved.";
      $("#fb-modal").classList.add("open");
    };
  } catch { $("#interviews").innerHTML = `<li class="hint">Couldn't load interviews.</li>`; }
});

$("#fb-close").onclick = () => $("#fb-modal").classList.remove("open");
$("#fb-modal").onclick = (e) => { if (e.target.id === "fb-modal") $("#fb-modal").classList.remove("open"); };

$("#delete").onclick = async () => {
  if (!confirm("Delete your RoleWow account and all your data? This can't be undone.")) return;
  const u = auth.currentUser;
  try {
    const ints = await getDocs(collection(db, "users", u.uid, "interviews"));
    await Promise.all(ints.docs.map((d) => deleteDoc(d.ref)));
    await setDoc(doc(db, "subscribers", u.uid), { email: u.email, uid: u.uid, categories: [], regions: [], active: false }, { merge: true }).catch(() => {});
    await deleteDoc(doc(db, "users", u.uid));
    await deleteUser(u);
    location.href = "/";
  } catch (err) {
    if (err.code === "auth/requires-recent-login") toast("For safety, please sign out, sign in again, then delete.");
    else toast(friendlyError(err));
  }
};
