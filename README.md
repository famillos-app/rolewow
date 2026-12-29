# RoleWow — setup guide (no coding needed)

RoleWow is a job board for **social media, editorial & content, marketing, sales and business development** roles at top companies in the **US, UK, Europe and remote**.

**What runs by itself, for free:**
- **Every Monday** a GitHub robot collects new jobs from ~55 top companies' career pages, plus remote jobs from Himalayas, and updates the website.
- Right after, it **emails every subscriber** the new jobs that match the roles and locations they picked.
- Visitors can **sign in** (Google or email), **save jobs**, do a **free AI mock interview** with scored feedback, and **join the waitlist** for interviews with real interviewers.
- Next to every job there's an **affiliate course** (Coursera/Udemy) and a **"Practise this interview"** link. **Every click is counted** so you can see demand.

**Free services used:** GitHub (hosting and the weekly robot), Firebase (logins, database, AI on the free Spark plan), Brevo (emails, 300 a day free), ImprovMX (free email forwarding for hello@rolewow.com).

Setup takes about an hour, one time. Do the steps in order.

---

## 1. Put the code on GitHub
1. Create a free account at github.com, then click **New repository**. Name it `rolewow` and make it **Public** (needed for free GitHub Pages).
2. Click **uploading an existing file**. Drag in **everything inside** the unzipped `rolewow` folder (including the hidden `.github` folder: on Mac press Cmd+Shift+. in Finder to see it), then click **Commit changes**.
   - If dragging the `.github` folder doesn't work: in the repo click **Add file > Create new file**, type `.github/workflows/weekly.yml`, paste the contents of that file, and commit. Do the same for `.github/workflows/pages.yml`.

## 2. Turn on the website
1. In the repo, go to **Settings > Pages**. Under **Source**, choose **GitHub Actions**.
2. Under **Custom domain**, type `rolewow.com` and save.
3. At your domain registrar (where you bought rolewow.com), add these DNS records:
   - 4 × **A** records for `@`: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
   - 1 × **CNAME** record for `www` pointing to `YOUR-GITHUB-USERNAME.github.io`
4. After DNS works (minutes to a few hours), tick **Enforce HTTPS** in Settings > Pages.

## 3. Connect Firebase (logins, database, AI)
1. Go to console.firebase.google.com, click **Create a project** and name it `rolewow` (Google Analytics is optional).
2. **Authentication > Get started**: turn on **Google** and **Email/Password**. Then go to **Settings > Authorized domains** and add `rolewow.com`.
3. **Firestore Database > Create database**. Pick a location close to your users (e.g. `eur3` or `nam5`) and start in **production mode**. Open the **Rules** tab, paste everything from `firestore.rules`, and click **Publish**.
4. **Project settings (gear icon) > Your apps > Web (</>)**: register an app called "RoleWow". Copy the `firebaseConfig` values into `assets/js/config.js` on GitHub (click the file, then the pencil icon to edit, then Commit).
5. **AI Logic** (under *AI Services* in the left menu) **> Get started**. Choose **Gemini Developer API** (free, no billing). The setup also turns on **App Check**:
   - Create a **reCAPTCHA v3** key at google.com/recaptcha/admin (add `rolewow.com`), then paste the **secret key** into Firebase App Check for your web app.
   - Put the **site key** into `recaptchaSiteKey` in `assets/js/config.js`.
6. Back in `config.js`, check `site.company` and `companyAddress`. They're set to **Asistos Ltd, London**. Change them if RoleWow belongs to a different company.

## 4. Load the first jobs
In the repo, go to **Actions > Weekly jobs + newsletter > Run workflow**. Wait about 3–5 minutes and refresh rolewow.com. From now on it runs by itself every Monday.

The log lists any company names that weren't found (some companies change their job system). To add or remove companies, edit `scripts/sources.json`: there are instructions at the top of the file.

## 5. Weekly emails (Brevo)
1. Sign up at brevo.com (free). Go to **Senders, Domains & Dedicated IPs > Domains**, add `rolewow.com` and add the DNS records it shows you at your registrar. This stops emails landing in spam.
2. Go to **SMTP & API > API keys** and create a key.
3. In Firebase, go to **Project settings > Service accounts > Generate new private key**. This downloads a .json file. Keep it secret.
4. In GitHub, go to **Settings > Secrets and variables > Actions > New repository secret** and add:
   - `BREVO_API_KEY`: the Brevo key
   - `NEWSLETTER_FROM_EMAIL`: `jobs@rolewow.com`
   - `FIREBASE_SERVICE_ACCOUNT`: open the downloaded .json file in a text editor and paste **all** of it
   - `COMPANY_ADDRESS` (optional): the postal address shown at the bottom of emails, e.g. `Asistos Ltd, 1 Example St, London, UK`
   - `HIMALAYAS_API_KEY` (optional): a free key from himalayas.app/api gives higher limits

Brevo's free plan sends 300 emails a day. The robot stops at 290. When you pass about 250 subscribers, upgrade Brevo and raise `MAX_EMAILS` in `.github/workflows/weekly.yml`.

## 6. hello@rolewow.com (free forwarding)
Sign up at improvmx.com, add `rolewow.com`, and forward `hello@` to your Gmail. Add the 2 MX records it shows. If Brevo also asked for an SPF (TXT) record, combine them into **one** TXT record: `v=spf1 include:spf.improvmx.com include:spf.brevo.com ~all`.

## 7. Affiliate courses (Coursera + Udemy through Impact)
Both programmes run on **Impact.com**. One Impact account covers both.
1. Sign up at **impact.com** as a partner. Add rolewow.com as your website and fill in the tax form.
2. In Impact, search the marketplace for **Coursera** and **Udemy** and apply to both. Approval can take a few days, and the site should be live with jobs first.
3. Once approved, go to **Brand Creatives**, pick a plain **text link**, click **Get Ad Code**, and copy the tracking link. It looks like `https://coursera.pxf.io/c/1234567/123456/12345`.
4. Paste it into `affiliateLinks` in `data/courses.json` (Coursera's in `"Coursera"`, Udemy's in `"Udemy"`). Done: **every** course link on the site and in emails becomes an affiliate link automatically.

**How courses are matched to jobs:** each course in `data/courses.json` has `keywords`. Every week each job is matched to the course whose keywords best fit its title (an "SEO Manager" job gets the SEO course, a "Copywriter" job gets the copywriting course). To add a course, copy one entry, change the `id`, `title`, `url` and `keywords`, and save.

**Where you see results:** clicks and saves are counted in Firebase and summarised in your **weekly demand report email** (step 9). Sales and commissions show in your Impact dashboard.

## 8. More jobs: JSearch (LinkedIn, Indeed, Glassdoor via Google Jobs) and Adzuna
These only switch on once their keys are added. Without keys the site still works.
- **JSearch** ($25/month "Pro" plan covers the default settings, about 450 requests a month):
  - Option A: sign up at **rapidapi.com**, search "JSearch", subscribe, and copy your `X-RapidAPI-Key`. Add it as GitHub secret `JSEARCH_RAPIDAPI_KEY`.
  - Option B: sign up at **openwebninja.com**, subscribe to JSearch, copy the API key, and add it as `JSEARCH_API_KEY`.
- **Adzuna** (free): sign up at **developer.adzuna.com** and create an app. Add `ADZUNA_APP_ID` and `ADZUNA_APP_KEY` as GitHub secrets. Adzuna requires a "Jobs by Adzuna" credit, which the site already shows on its listings.

What gets searched, and which countries, is set in `scripts/sources.json` (`jsearch` and `adzuna` sections). The `filters` section removes recruitment agencies, internships, commission-only and very low-paid ads from these job sites. Jobs from top companies' own pages are never filtered and always rank first. If the same job appears on several sites, it's shown once.

## 9. Weekly demand report (to you)
Add a GitHub secret `REPORT_EMAIL` with your email. Every Monday you'll get: course clicks and saves (by course), Apply clicks by role type, AI interviews started, new subscribers, and the real-interviewer waitlist with the roles people are preparing for. It uses the same Brevo and Firebase secrets as step 5.

## Job pages and interview prep reminders
- Every job has its own page on RoleWow (`job.html?id=…`), with the best-matched course ("This role pays up to £85k. Getting skilled up costs less than a day's pay.", shown only on jobs paying about $45k / £35k or more), skills to build, and interview prep. The weekly email links to these pages too.
- After someone clicks **Apply**, the employer's site opens in a new tab. When they come back, RoleWow asks "Application sent? Now get ready for the interview." with a mock interview button, **Remind me in 3 days** (email) and **Add prep to my calendar** (a calendar file, no setup needed).
- Applied jobs show an **Applied** badge and a **Prep for interview** button on the job list, and are listed under **My applications** in each person's account.
- Reminder emails are sent by a second robot that runs **every day** (`.github/workflows/reminders.yml`). It uses the same Firebase and Brevo secrets as step 5, so there's nothing extra to set up. **Publish the updated `firestore.rules` again** (Firebase > Firestore > Rules), because reminders need the new rule.

## Where to see demand
In Firebase, open **Firestore Database > Data**:
- `clicks`: every course click (`type: course`), course save (`course_save`), Apply click, interview click and real-interviewer click
- `waitlist`: people who want a real-interviewer mock interview (with the role they're preparing for)
- `subscribers`: newsletter signups

## Later: paid interviews with real interviewers
Create a **Stripe Payment Link** (e.g. £49 for a 45-minute session) and paste it into `humanInterviewPaymentLink` in `assets/js/config.js`. The waitlist button then becomes **Book a session**.

## Good to know
- Jobs come from companies' own public job boards (Greenhouse, Lever, Ashby), Himalayas, and (once keys are added) JSearch and Adzuna. Each job links to the original ad or the site it was found on, with the source credited.
- Remotive was left out on purpose: its terms don't allow showing their jobs on a site that collects email signups.
- The **$100k+** filter uses rough currency conversion (in `scripts/lib.mjs`).
- To preview the weekly email on your computer (needs Node 22): `node scripts/send-newsletter.mjs --dry-run` creates `newsletter-preview.html`.
