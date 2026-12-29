// Daily: sends the "Time to prep for your interview" emails people asked for after
// applying ("Remind me in 3 days"), then deletes each reminder once sent.
// Uses the same GitHub secrets as the newsletter.
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = (process.env.SITE_URL || 'https://rolewow.com').replace(/\/$/, '');
const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function renderReminder(r, course) {
  const interview = `${SITE}/interview.html?role=${encodeURIComponent(r.title)}&company=${encodeURIComponent(r.company)}&cat=${encodeURIComponent(r.category || '')}&job=${encodeURIComponent(r.jobId)}`;
  const html = `<!doctype html><html><body style="margin:0;background:#f4f6f5;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
  <table role="presentation" width="100%" style="max-width:560px;background:#fff;border-radius:14px;padding:28px">
    <tr><td>
      <a href="${SITE}"><img src="${SITE}/assets/img/logo@2x.png" alt="RoleWow" height="30" style="display:block;border:0;height:30px;width:auto"></a>
      <h1 style="font-family:Georgia,serif;font-size:22px;color:#111;margin:20px 0 6px">Time to prep for your ${esc(r.company)} interview</h1>
      <p style="color:#555;font-size:15px;line-height:1.5;margin:0 0 20px">You applied for <b>${esc(r.title)}</b> at ${esc(r.company)} 3 days ago. A 15-minute practice run now makes the real interview easier, whenever they call.</p>
      <a href="${interview}" style="display:inline-block;background:#111;color:#fff;padding:13px 20px;border-radius:10px;text-decoration:none;font-size:15px;font-weight:bold">Start your free AI mock interview</a>
      ${course ? `<p style="font-size:14px;color:#444;margin:22px 0 0">Brush up a key skill: <a href="${SITE}/go.html?c=${encodeURIComponent(course.id)}&from=reminder" style="color:#007a41">${esc(course.title)}</a> (${esc(course.provider)}, affiliate link)</p>` : ''}
      <p style="font-size:12px;color:#888;margin:26px 0 0;line-height:1.5">You asked for this one-off reminder on rolewow.com. We won't send another for this job.<br>${esc(process.env.COMPANY_ADDRESS || 'Asistos Ltd, London, United Kingdom')}</p>
    </td></tr>
  </table></td></tr></table></body></html>`;
  return { html, subject: `Time to prep: ${r.title} at ${r.company}` };
}

async function main() {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT || !process.env.BREVO_API_KEY || !process.env.NEWSLETTER_FROM_EMAIL) {
    console.log('Reminders skipped: Firebase or Brevo secrets not set yet.');
    return;
  }
  const { initializeApp, cert } = await import('firebase-admin/app');
  const { getFirestore, Timestamp } = await import('firebase-admin/firestore');
  const app = initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
  const db = getFirestore(app);
  const courses = JSON.parse(await readFile(join(ROOT, 'data', 'courses.json'), 'utf8'));
  const all = Object.values(courses.courses || {}).flat();

  const snap = await db.collection('reminders').where('sendAfter', '<=', Timestamp.now()).limit(280).get();
  let sent = 0;
  for (const d of snap.docs) {
    const r = d.data();
    const { html, subject } = renderReminder(r, all.find((c) => c.id === r.course));
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sender: { name: 'RoleWow', email: process.env.NEWSLETTER_FROM_EMAIL }, to: [{ email: r.email }], subject, htmlContent: html }),
    });
    if (res.ok) { await d.ref.delete(); sent++; }
    else console.log(`Failed one reminder: ${res.status}`);
    await new Promise((ok) => setTimeout(ok, 150));
  }
  console.log(`Sent ${sent} reminder emails.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
