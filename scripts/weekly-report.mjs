// Weekly demand report emailed to you (the owner): what people clicked and saved
// in the last 7 days, so you can see which courses and features have demand.
// Needs the same secrets as the newsletter, plus REPORT_EMAIL (where to send it).

import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATEGORIES } from './lib.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function buildReport({ clicks, newSubs, waitlist, jobsData, courses }) {
  const courseName = new Map(Object.values(courses.courses || {}).flat().map((c) => [c.id, `${c.title} (${c.provider})`]));
  const count = (arr, keyFn) => {
    const m = new Map();
    for (const x of arr) { const k = keyFn(x); if (k) m.set(k, (m.get(k) || 0) + 1); }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const byType = (t) => clicks.filter((c) => c.type === t);
  const courseClicks = count(byType('course'), (c) => courseName.get(String(c.item).split('|')[0]) || String(c.item).split('|')[0]);
  const courseSaves = count(byType('course_save'), (c) => courseName.get(c.item) || c.item);
  const applyByCat = count(byType('apply'), (c) => CATEGORIES[c.category] || 'Other');
  const interviewStarts = byType('interview_cta').filter((c) => String(c.item).startsWith('start|')).length;
  const interviewClicks = byType('interview_cta').length - interviewStarts;
  const humanClicks = byType('human_interview').length;

  const table = (rows, empty) => rows.length
    ? `<table cellpadding="6" style="border-collapse:collapse;font-size:14px">${rows.slice(0, 15).map(([k, v]) => `<tr><td style="border-bottom:1px solid #eee">${esc(k)}</td><td style="border-bottom:1px solid #eee;text-align:right"><b>${v}</b></td></tr>`).join('')}</table>`
    : `<p style="color:#888;font-size:14px">${empty}</p>`;
  const stat = (label, n) => `<td style="padding:10px 14px;background:#e7f7ef;border-radius:10px;text-align:center"><div style="font-size:22px;font-weight:800;color:#007a41">${n}</div><div style="font-size:12px;color:#555">${label}</div></td>`;

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:640px;margin:auto;color:#15131f">
    <img src="https://rolewow.com/assets/img/logo@2x.png" alt="RoleWow" height="28" style="height:28px;width:auto;display:block;margin-bottom:10px"><h2 style="font-family:Georgia,serif;margin:0 0 4px">Weekly demand report</h2>
    <p style="color:#555;margin-top:0">Last 7 days · ${jobsData.count} jobs live (${jobsData.newThisWeek} new this week)</p>
    <table cellspacing="8"><tr>
      ${stat('Course clicks', byType('course').length)}${stat('Course saves', byType('course_save').length)}
      ${stat('Apply clicks', byType('apply').length)}${stat('Interviews started', interviewStarts)}
    </tr><tr>
      ${stat('New subscribers', newSubs)}${stat('Real-interviewer waitlist', waitlist.length)}
      ${stat('"Practise" clicks', interviewClicks)}${stat('Real-interviewer clicks', humanClicks)}
    </tr></table>
    <h3>Most clicked courses</h3>${table(courseClicks, 'No course clicks yet.')}
    <h3>Most saved courses</h3>${table(courseSaves, 'No saved courses yet.')}
    <h3>Apply clicks by role type</h3>${table(applyByCat, 'No apply clicks yet.')}
    <h3>Waitlist: roles people are preparing for</h3>${table(count(waitlist, (w) => w.role || '(not given)'), 'Nobody joined this week.')}
    <p style="color:#888;font-size:12px">Sales and commissions are in your Impact dashboard (app.impact.com). Full data: Firebase > Firestore > clicks.</p>
  </div>`;
  return html;
}

async function main() {
  const to = process.env.REPORT_EMAIL;
  if (!to || !process.env.FIREBASE_SERVICE_ACCOUNT || !process.env.BREVO_API_KEY || !process.env.NEWSLETTER_FROM_EMAIL) {
    console.log('Weekly report skipped: REPORT_EMAIL (or the newsletter secrets) not set.');
    return;
  }
  const { initializeApp, cert } = await import('firebase-admin/app');
  const { getFirestore, Timestamp } = await import('firebase-admin/firestore');
  const app = initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) }, 'report');
  const db = getFirestore(app);
  const since = Timestamp.fromMillis(Date.now() - 7 * 864e5);
  const [clicksSnap, subsSnap, waitSnap] = await Promise.all([
    db.collection('clicks').where('ts', '>=', since).get(),
    db.collection('subscribers').where('createdAt', '>=', since).get(),
    db.collection('waitlist').where('createdAt', '>=', since).get(),
  ]);
  const jobsData = JSON.parse(await readFile(join(ROOT, 'data', 'jobs.json'), 'utf8'));
  const courses = JSON.parse(await readFile(join(ROOT, 'data', 'courses.json'), 'utf8'));
  const html = buildReport({
    clicks: clicksSnap.docs.map((d) => d.data()), newSubs: subsSnap.size,
    waitlist: waitSnap.docs.map((d) => d.data()), jobsData, courses,
  });
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sender: { name: 'RoleWow', email: process.env.NEWSLETTER_FROM_EMAIL },
      to: [{ email: to }], subject: `RoleWow weekly report: ${clicksSnap.size} clicks, ${subsSnap.size} new subscribers`, htmlContent: html,
    }),
  });
  if (!res.ok) throw new Error(`Brevo ${res.status}: ${await res.text()}`);
  console.log(`Report sent to ${to}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
