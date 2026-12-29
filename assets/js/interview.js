// AI mock interview using Firebase AI Logic (Gemini Developer API, free Spark plan).
import { getAI, getGenerativeModel, GoogleAIBackend } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-ai.js";
import { renderChrome, esc, toast, openAuth } from "./ui.js";
import {
  app, configured, db, onUser, currentUser, track, doc, getDoc, setDoc, addDoc, collection, serverTimestamp,
} from "./fb.js";
import { interview as cfg } from "./config.js";
import { markPractised } from "./apply.js";

renderChrome("interview");
const $ = (s) => document.querySelector(s);
$("#free-n").textContent = cfg.freePerDay;

// Pre-fill from "Practise this interview" links on job cards.
const p = new URLSearchParams(location.search);
if (p.get("role")) $("#i-role").value = p.get("role");
if (p.get("company")) $("#i-company").value = p.get("company");

onUser((u) => { if (u && !$("#w-email").value) $("#w-email").value = u.email || ""; });

let chat = null, answered = 0, transcript = [], meta = {}, finished = false, busy = false;
const today = () => new Date().toISOString().slice(0, 10);

function addMsg(role, text) {
  const div = document.createElement("div");
  div.className = `msg ${role}`;
  div.textContent = text;
  $("#log").append(div);
  $("#log").scrollTop = $("#log").scrollHeight;
  return div;
}

function systemPrompt(m) {
  const style = {
    mixed: "a mix of behavioural questions and role-specific skill questions",
    behavioural: "behavioural questions that invite STAR-format stories",
    role: "role-specific skill, scenario and mini case questions",
    screen: "a recruiter phone screen: motivation, background, salary expectations, logistics",
  }[m.type];
  return `You are an experienced, friendly but rigorous hiring manager interviewing a candidate for the role "${m.role}"${m.company ? ` at ${m.company}` : ""} (${m.level}).
Use ${style}. Make questions realistic for this exact role and seniority, the way top companies interview for social media, content, marketing, sales and business development jobs.
${m.jd ? `The job description is:\n"""${m.jd.slice(0, 4000)}"""\nBase some questions on it.` : ""}
Rules:
- Ask exactly ONE question per message. Keep each message short (under 80 words).
- After each answer, give at most one short sentence of reaction (no scoring yet), then ask the next question. You may ask one brief follow-up instead of a new question if the answer was vague.
- Never answer for the candidate. Stay in role as the interviewer. Plain text only, no markdown headings.
- When told "FEEDBACK NOW", stop interviewing and give feedback in this format:
Overall score: X/10
What went well: 2-3 bullet points
What to improve: 2-3 bullet points, specific and actionable
Question by question: one line per question with a score out of 10
A stronger answer: rewrite the candidate's weakest answer as a model answer (under 150 words)
Next step: one practical thing to practise before the real interview.`;
}

async function checkQuota(uid) {
  const ref = doc(db, "users", uid);
  const snap = await getDoc(ref);
  const d = snap.data() || {};
  const count = d.interviewDay === today() ? d.interviewCount || 0 : 0;
  return { ref, count };
}

$("#setup-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $("#setup-err");
  err.hidden = true;
  if (!configured) { err.hidden = false; err.textContent = "The AI interviewer will work once Firebase is connected (README step 3)."; return; }
  if (!currentUser) { openAuth("Sign in to start your free mock interview."); return; }
  const btn = e.submitter; btn.disabled = true;
  try {
    const { ref, count } = await checkQuota(currentUser.uid);
    if (count >= cfg.freePerDay) {
      err.hidden = false;
      err.textContent = `You've used today's ${cfg.freePerDay} free mock interviews. Come back tomorrow, or join the waitlist below for a real interviewer.`;
      return;
    }
    meta = { role: $("#i-role").value.trim(), company: $("#i-company").value.trim(), level: $("#i-level").value, type: $("#i-type").value, jd: $("#i-jd").value.trim() };
    const ai = getAI(app, { backend: new GoogleAIBackend() });
    const model = getGenerativeModel(ai, { model: cfg.model, systemInstruction: systemPrompt(meta), generationConfig: { temperature: 0.8, maxOutputTokens: 900 } });
    chat = model.startChat();
    await setDoc(ref, { interviewDay: today(), interviewCount: count + 1 }, { merge: true });
    track("interview_cta", `start|${meta.role}`);
    markPractised(p.get("job"));

    $("#setup").hidden = true;
    $("#chat").hidden = false;
    $("#chat-title").textContent = `${meta.role}${meta.company ? " · " + meta.company : ""}`;
    answered = 0; transcript = []; finished = false;
    $("#log").innerHTML = "";
    addMsg("note", "Interview started. Answer as you would in the real thing.");
    await ask(`Start the interview: greet me in one sentence and ask question 1 of ${cfg.questions}.`, true);
  } catch (ex) {
    console.error(ex);
    err.hidden = false;
    err.textContent = "Couldn't start the interview. Please try again in a minute.";
  } finally { btn.disabled = false; }
});

async function ask(text, hidden = false) {
  busy = true;
  $("#send").disabled = true;
  if (!hidden) addMsg("me", text);
  const bubble = addMsg("ai", "");
  bubble.classList.add("typing");
  try {
    const result = await chat.sendMessageStream(text);
    let full = "";
    for await (const chunk of result.stream) {
      full += chunk.text();
      bubble.classList.remove("typing");
      bubble.textContent = full;
      $("#log").scrollTop = $("#log").scrollHeight;
    }
    transcript.push({ q: full });
    return full;
  } catch (ex) {
    console.error(ex);
    bubble.classList.remove("typing");
    bubble.textContent = "Sorry, the interviewer had a connection problem. Please send your answer again.";
    throw ex;
  } finally {
    busy = false;
    $("#send").disabled = finished;
    updateProgress();
  }
}

function updateProgress() {
  $("#progress").textContent = finished ? "Feedback ready" : `Question ${Math.min(answered + 1, cfg.questions)} of ${cfg.questions}`;
}

// Ask for feedback (optionally sending the last answer in the same message) and save it.
async function finish(lastAnswer = "") {
  if (finished || !chat) return;
  finished = true;
  $("#end").disabled = true;
  addMsg("note", lastAnswer ? "That was the last question. Preparing your feedback…" : "Preparing your feedback…");
  try {
    const feedback = await ask(lastAnswer ? `${lastAnswer}\n\nFEEDBACK NOW` : "FEEDBACK NOW", true);
    $("#answer-form").hidden = true;
    $("#end").hidden = true;
    await addDoc(collection(db, "users", currentUser.uid, "interviews"), {
      ...meta, jd: (meta.jd || "").slice(0, 2000), transcript: transcript.slice(0, 40), feedback, createdAt: serverTimestamp(),
    });
    const again = document.createElement("div");
    again.className = "msg note";
    again.innerHTML = `Saved to <a href="/account.html">your account</a>. <a href="/interview.html">Practise another</a> · <a href="#human">Try a real interviewer (soon)</a>`;
    $("#log").append(again);
  } catch {
    finished = false;
    $("#end").disabled = false;
    $("#send").disabled = false;
  }
}

$("#answer-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = $("#answer").value.trim();
  if (!text || busy || finished) return;
  $("#answer").value = "";
  transcript.push({ a: text });
  answered++;
  addMsg("me", text);
  try {
    if (answered >= cfg.questions) await finish(text);
    else await ask(`${text}\n\n(This was my answer to question ${answered}. React briefly, then ask question ${answered + 1} of ${cfg.questions}.)`, true);
  } catch {
    // Let them resend the same answer.
    answered--; transcript.pop();
    $("#answer").value = text;
  }
});

$("#end").addEventListener("click", () => { if (!busy) finish(); });
$("#answer").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#answer-form").requestSubmit(); }
});

// Waitlist for real interviewers (later: paid booking via Stripe Payment Link).
if (cfg.humanInterviewPaymentLink) {
  $("#human .soon").textContent = "Now booking";
  $("#w-btn").textContent = "Book a session";
}
$("#wait-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("#w-email").value.trim(), role = $("#w-role").value.trim();
  track("human_interview", role || "unknown");
  if (cfg.humanInterviewPaymentLink) { location.href = cfg.humanInterviewPaymentLink; return; }
  if (!configured) { $("#w-msg").textContent = "The waitlist will work once Firebase is connected."; return; }
  try {
    await addDoc(collection(db, "waitlist"), { email, role: role.slice(0, 200), createdAt: serverTimestamp(), ...(currentUser ? { uid: currentUser.uid } : {}) });
    $("#w-msg").className = "ok";
    $("#w-msg").textContent = "You're on the list! We'll email you when bookings open.";
    e.target.reset();
  } catch {
    $("#w-msg").className = "error";
    $("#w-msg").textContent = "Couldn't add you. Check the email and try again.";
  }
});
