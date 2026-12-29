// Weekly newsletter. For each active subscriber in Firebase, picks this week's new
// jobs that match their chosen categories and regions, and emails them via Brevo.
//
// Needs these GitHub secrets (see README):
//   FIREBASE_SERVICE_ACCOUNT  – the JSON key of a Firebase service account
//   BREVO_API_KEY             – from Brevo > SMTP & API > API keys
//   NEWSLETTER_FROM_EMAIL     – e.g. jobs@rolewow.com (domain verified in Brevo)
// Optional: SITE_URL (default https://rolewow.com), MAX_EMAILS (default 290, Brevo free = 300/day)

import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATEGORIES } from './lib.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = (process.env.SITE_URL || 'https://rolewow.com').replace(/\/$/, '');
const FROM = process.env.NEWSLETTER_FROM_EMAIL;
const MAX_EMAILS = Number(process.env.MAX_EMAILS || 290);
const PER_EMAIL = 12;
const DRY_RUN = process.argv.includes('--dry-run');

const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function pickJobs(jobs, sub) {
  const cats = sub.categories?.length ? sub.categories : Object.keys(CATEGORIES);
  const regs = sub.regions?.length ? sub.regions : ['us', 'uk', 'europe', 'remote'];
  return jobs
    .filter((j) => cats.includes(j.category) && j.regions.some((r) => regs.includes(r)))
    .slice(0, PER_EMAIL);
}

export function renderEmail(jobs, sub, courses) {
  const unsub = `${SITE}/unsubscribe.html?id=${encodeURIComponent(sub.id)}`;
  const list = Object.values(courses?.courses || {}).flat();
  const course = list.find((c) => c.id === jobs[0]?.course) || courses?.courses?.[jobs[0]?.category]?.[0];
  const page = (j) => `${SITE}/job.html?id=${encodeURIComponent(j.id)}`;
  const rows = jobs.map((j) => `
    <tr><td style="padding:14px 0;border-bottom:1px solid #eee">
      <a href="${page(j)}" style="font-size:16px;font-weight:700;color:#111;text-decoration:none">${esc(j.title)}</a>
      <div style="color:#555;font-size:14px;margin-top:4px">${esc(j.company)} · ${esc(j.location)}${j.salary ? ` · <b style="color:#0a7d4f">${esc(j.salary)}</b>` : ''}</div>
      <a href="${page(j)}" style="display:inline-block;margin-top:8px;font-size:13px;color:#007a41">View job →</a>
    </td></tr>`).join('');
  const html = `<!doctype html><html><body style="margin:0;background:#f4f6f5;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
  <table role="presentation" width="100%" style="max-width:600px;background:#fff;border-radius:14px;padding:28px">
    <tr><td><a href="${SITE}"><img src="${SITE}/assets/img/logo@2x.png" alt="RoleWow" width="150" height="30" style="display:block;border:0;height:30px;width:auto"></a>
      <h1 style="font-family:Georgia,serif;font-size:21px;color:#111;margin:18px 0 4px">${jobs.length} new roles picked for you this week</h1>
      <p style="color:#555;font-size:14px;margin:0 0 8px">Social media, content, marketing, sales and BD roles at great companies.</p></td></tr>
    ${rows}
    <tr><td style="padding:20px 0 0">
      <div style="background:#e7f7ef;border-radius:12px;padding:16px">
        <b style="color:#111">Got an interview coming up?</b>
        <p style="color:#444;font-size:14px;margin:6px 0 10px">Practise with a free AI mock interview tailored to the role.</p>
        <a href="${SITE}/interview.html" style="background:#111111;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-size:14px">Start a mock interview</a>
        ${course ? `<p style="font-size:13px;color:#444;margin:14px 0 0">Recommended course: <a href="${SITE}/go.html?c=${encodeURIComponent(course.id)}&from=email" style="color:#007a41">${esc(course.title)}</a> (${esc(course.provider)})</p>` : ''}
      </div></td></tr>
    <tr><td style="padding-top:22px;font-size:12px;color:#888;line-height:1.5">
      <a href="${SITE}" style="color:#007a41">See all jobs on rolewow.com</a><br>
      You get this because you subscribed to RoleWow job alerts. <a href="${unsub}" style="color:#888">Unsubscribe</a><br>
      Some course links are affiliate links: we may earn a commission at no extra cost to you.<br>
      ${esc(process.env.COMPANY_ADDRESS || 'Asistos Ltd, London, United Kingdom')}
    </td></tr>
  </table></td></tr></table></body></html>`;
  const text = `RoleWow — ${jobs.length} new roles this week\n\n` +
    jobs.map((j) => `${j.title} — ${j.company} (${j.location})${j.salary ? ' ' + j.salary : ''}\n${SITE}/job.html?id=${encodeURIComponent(j.id)}`).join('\n\n') +
    `\n\nUnsubscribe: ${unsub}`;
  return { html, text, unsub };
}

async function sendBrevo(to, subject, html, text, unsub) {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: 'RoleWow Jobs', email: FROM },
      to: [{ email: to }],
      subject, htmlContent: html, textContent: text,
      headers: { 'List-Unsubscribe': `<${unsub}>` },
    }),
  });
  if (!res.ok) throw new Error(`Brevo ${res.status}: ${await res.text()}`);
}

async function main() {
  if (!DRY_RUN && (!process.env.FIREBASE_SERVICE_ACCOUNT || !process.env.BREVO_API_KEY || !FROM)) {
    console.log('Newsletter skipped: FIREBASE_SERVICE_ACCOUNT, BREVO_API_KEY or NEWSLETTER_FROM_EMAIL not set yet.');
    return;
  }
  const data = JSON.parse(await readFile(join(ROOT, 'data', 'jobs.json'), 'utf8'));
  const courses = JSON.parse(await readFile(join(ROOT, 'data', 'courses.json'), 'utf8'));
  const today = data.updatedAt.slice(0, 10);
  const fresh = data.jobs.filter((j) => j.firstSeen === today);
  console.log(`${fresh.length} new jobs this week`);
  if (!fresh.length) return;

  let subs;
  if (DRY_RUN) {
    subs = [{ id: 'test', email: 'you@example.com', categories: [], regions: [] }];
  } else {
    const { initializeApp, cert } = await import('firebase-admin/app');
    const { getFirestore } = await import('firebase-admin/firestore');
    initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
    const snap = await getFirestore().collection('subscribers').get();
    const all = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    // If someone signed up twice and unsubscribed once, respect the unsubscribe
    // unless they signed up again afterwards.
    const ms = (t) => (t?.toMillis ? t.toMillis() : 0);
    const lastUnsub = new Map();
    for (const s of all) if (s.active === false) {
      const e = String(s.email || '').toLowerCase().trim();
      lastUnsub.set(e, Math.max(lastUnsub.get(e) || 0, ms(s.unsubscribedAt) || 1));
    }
    subs = all.filter((s) => s.active === true &&
      ms(s.createdAt) > (lastUnsub.get(String(s.email || '').toLowerCase().trim()) || 0) - 1);
    // newest preferences first
    subs.sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
  }

  const seenEmails = new Set();
  let sent = 0, skipped = 0;
  for (const sub of subs) {
    const email = String(sub.email || '').toLowerCase().trim();
    if (!email || seenEmails.has(email)) continue;
    seenEmails.add(email);
    if (sent >= MAX_EMAILS) { skipped++; continue; }
    const jobs = pickJobs(fresh, sub);
    if (!jobs.length) continue;
    const { html, text, unsub } = renderEmail(jobs, sub, courses);
    const subject = `${jobs.length} new roles this week: ${jobs[0].title} at ${jobs[0].company} and more`;
    if (DRY_RUN) {
      const { writeFile } = await import('node:fs/promises');
      await writeFile(join(ROOT, 'newsletter-preview.html'), html);
      console.log(`Dry run: wrote newsletter-preview.html (${jobs.length} jobs). Subject: ${subject}`);
      continue;
    }
    try { await sendBrevo(email, subject, html, text, unsub); sent++; }
    catch (e) { console.log(`Failed for one subscriber: ${e.message}`); }
    await new Promise((r) => setTimeout(r, 150));
  }
  console.log(`Sent ${sent} emails.${skipped ? ` ${skipped} not sent: daily limit reached (raise MAX_EMAILS once you upgrade Brevo).` : ''}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
