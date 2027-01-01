// Weekly job refresh. Reads public job boards of well-known companies (Greenhouse,
// Lever, Ashby) plus the Himalayas remote-jobs API, keeps only social media,
// content, marketing, sales and business-development roles in the US, UK,
// Europe or remote, and writes them to data/jobs.json for the website.
//
// Run: node scripts/fetch-jobs.mjs   (needs Node 20+, no packages)

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  categorize, regionsFor, parseSalary, salaryUsd, formatSalary, stripHtml, snippet, slug,
} from './lib.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'data', 'jobs.json');
const MAX_JOBS = 6000;
const MAX_AGE_DAYS = 60; // drop aggregator listings older than this
const UA = 'RoleWowBot/1.0 (+https://rolewow.com)';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const failed = [];

async function getJson(url, headers = {}) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json', ...headers } });
      if (res.status === 404) return null;
      if (res.status === 429 && attempt < 3) { await sleep(5000 * attempt); continue; }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (attempt === 3) throw e;
      await sleep(1500 * attempt);
    }
  }
}

function prettyCompany(token) {
  const names = { voxmedia: 'Vox Media', hellofresh: 'HelloFresh', sproutsocial: 'Sprout Social', n26: 'N26', posthog: 'PostHog', elevenlabs: 'ElevenLabs', openai: 'OpenAI', buzzfeed: 'BuzzFeed', gitlab: 'GitLab', mongodb: 'MongoDB' };
  return names[token] || token.charAt(0).toUpperCase() + token.slice(1);
}

let FILTERS = { excludeCompanyWords: [], excludeTitleWords: [], minYearlySalaryUsdIfShown: 0 };

function build({ source, sourceUrl, company, title, location, isRemote, countries, url, posted, text, salary, type, topCompany }) {
  title = stripHtml(title || '');
  company = stripHtml(company || '');
  if (!title || !company) return null;
  const category = categorize(title);
  if (!category) return null;
  if (!topCompany) {
    const c = company.toLowerCase(), t = title.toLowerCase();
    if (FILTERS.excludeCompanyWords.some((w) => c.includes(w))) return null;
    if (FILTERS.excludeTitleWords.some((w) => t.includes(w))) return null;
  }
  const regions = regionsFor(location, { isRemote, countries });
  if (!regions.length) return null;
  if (!url) return null;
  const plain = stripHtml(text || '');
  const sal = salary || parseSalary(plain);
  if (!topCompany && sal && FILTERS.minYearlySalaryUsdIfShown && salaryUsd(sal) < FILTERS.minYearlySalaryUsdIfShown) return null;
  return {
    id: slug(`${company}-${title}-${location}`).slice(0, 90) + '-' + slug(source).slice(0, 4),
    title: title.trim(),
    company,
    location: (location || (isRemote ? 'Remote' : '')).trim(),
    regions,
    category,
    type: type || '',
    salary: sal ? formatSalary(sal) : '',
    salaryUsd: sal ? salaryUsd(sal) : 0,
    posted: posted || null,
    url,
    source,
    sourceUrl: sourceUrl || '',
    topCompany: !!topCompany,
    summary: snippet(plain, 260),
    course: matchCourse(title, category),
  };
}

// --- Sources -----------------------------------------------------------------

async function greenhouse(token) {
  const data = await getJson(`https://boards-api.greenhouse.io/v1/boards/${token}/jobs?content=true`);
  if (!data?.jobs) { failed.push(`greenhouse:${token}`); return []; }
  const company = data.jobs[0]?.company_name || prettyCompany(token);
  return data.jobs.map((j) => build({
    source: 'company', company, title: j.title, location: j.location?.name,
    url: j.absolute_url, posted: j.first_published || j.updated_at, text: j.content, topCompany: true,
  }));
}

async function lever(token) {
  const data = await getJson(`https://api.lever.co/v0/postings/${token}?mode=json`);
  if (!Array.isArray(data)) { failed.push(`lever:${token}`); return []; }
  return data.map((j) => {
    const sr = j.salaryRange;
    const salary = sr && sr.min && (sr.interval || '').includes('year')
      ? { min: sr.min, max: sr.max || sr.min, currency: sr.currency || 'USD' } : null;
    const loc = [j.categories?.location, ...(j.categories?.allLocations || [])].filter(Boolean).join(' / ');
    return build({
      source: 'company', company: prettyCompany(token), title: j.text, location: loc,
      isRemote: j.workplaceType === 'remote', url: j.hostedUrl,
      posted: j.createdAt ? new Date(j.createdAt).toISOString() : null,
      text: j.descriptionPlain || j.description, salary, type: j.categories?.commitment, topCompany: true,
    });
  });
}

async function ashby(token) {
  const data = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${token}?includeCompensation=true`);
  if (!data?.jobs) { failed.push(`ashby:${token}`); return []; }
  return data.jobs.filter((j) => j.isListed !== false).map((j) => {
    const loc = [j.location, ...(j.secondaryLocations || []).map((s) => s.location)].filter(Boolean).join(' / ');
    const compText = j.compensation?.compensationTierSummary || j.compensation?.scrapeableCompensationSalarySummary || '';
    return build({
      source: 'company', company: prettyCompany(token), title: j.title, location: loc,
      isRemote: j.isRemote || j.workplaceType === 'Remote', url: j.jobUrl, posted: j.publishedAt,
      text: `${compText} ${j.descriptionPlain || ''}`, salary: parseSalary(compText), type: j.employmentType, topCompany: true,
    });
  });
}

async function himalayas(cfg) {
  const out = [];
  const seen = new Set();
  const headers = process.env.HIMALAYAS_API_KEY ? { Authorization: `Bearer ${process.env.HIMALAYAS_API_KEY}` } : {};
  for (const q of cfg.queries) {
    for (let page = 1; page <= (cfg.pagesPerQuery || 2); page++) {
      let data;
      try {
        data = await getJson(`https://himalayas.app/jobs/api/search?q=${encodeURIComponent(q)}&sort=recent&page=${page}`, headers);
      } catch (e) { failed.push(`himalayas:${q}`); break; }
      const jobs = data?.jobs || [];
      if (!jobs.length) break;
      for (const j of jobs) {
        if (seen.has(j.guid)) continue;
        seen.add(j.guid);
        if (j.expiryDate && j.expiryDate * 1000 < Date.now()) continue;
        const salary = j.minSalary && (!j.salaryPeriod || j.salaryPeriod === 'annual')
          ? { min: j.minSalary, max: j.maxSalary || j.minSalary, currency: j.currency || 'USD' } : null;
        const countries = j.locationRestrictions || [];
        out.push(build({
          source: 'Himalayas', sourceUrl: 'https://himalayas.app', company: j.companyName, title: j.title,
          location: countries.length ? `Remote (${countries.join(', ')})` : 'Remote (worldwide)',
          isRemote: true, countries, url: j.applicationLink,
          posted: j.pubDate ? new Date(j.pubDate * 1000).toISOString() : null,
          text: j.excerpt || j.description, salary, type: j.employmentType,
        }));
      }
      await sleep(1500);
    }
  }
  return out;
}

// JSearch (Google for Jobs: listings from LinkedIn, Indeed, Glassdoor, company sites…).
// Works with a RapidAPI key (JSEARCH_RAPIDAPI_KEY) or an OpenWeb Ninja key (JSEARCH_API_KEY).
async function jsearch(cfg) {
  const rapid = process.env.JSEARCH_RAPIDAPI_KEY;
  const direct = process.env.JSEARCH_API_KEY;
  if (!rapid && !direct) { log('jsearch: skipped (no key yet)'); return []; }
  const host = rapid ? 'https://jsearch.p.rapidapi.com' : 'https://api.openwebninja.com/jsearch';
  const headers = rapid
    ? { 'x-rapidapi-key': rapid, 'x-rapidapi-host': 'jsearch.p.rapidapi.com' }
    : { 'x-api-key': direct };
  // Newer JSearch (v5) uses /search-v2 with a cursor for the next page; older versions use
  // /search with page numbers. We try v5 first and fall back automatically.
  let useV2 = true;
  const out = [];
  let requests = 0;
  const cap = cfg.maxRequestsPerRun || 120;
  let stop = false; // set when the plan's monthly limit is reached
  for (const q of cfg.queries) {
    if (stop) break;
    for (const m of cfg.markets) {
      if (stop) break;
      let cursor = '';
      for (let page = 1; page <= (cfg.pagesPerQuery || 1); page++) {
        if (requests >= cap) { stop = true; log(`jsearch: reached this run's limit of ${cap} requests`); break; }
        const query = m.remote ? `remote ${q}` : `${q} in ${m.where}`;
        const params = new URLSearchParams({ query, num_pages: '1', country: m.country, date_posted: cfg.datePosted || 'week' });
        if (m.remote) params.set('work_from_home', 'true');
        if (useV2) { if (cursor) params.set('cursor', cursor); }
        else params.set('page', String(page));
        if (useV2 && page > 1 && !cursor) break; // no next page
        let data;
        try {
          data = await getJson(`${host}/${useV2 ? 'search-v2' : 'search'}?${params}`, headers); requests++;
          if (data === null && useV2) { // endpoint not found: switch to the older API and retry
            useV2 = false; params.delete('cursor'); params.set('page', String(page));
            data = await getJson(`${host}/search?${params}`, headers); requests++;
          }
        } catch (e) {
          if (/HTTP (429|403)/.test(e.message)) { stop = true; log('jsearch: monthly limit reached or key not accepted, skipping the rest until next month'); break; }
          failed.push(`jsearch:${query}`); break;
        }
        const d = data?.data;
        const jobs = Array.isArray(d) ? d : (d?.jobs || d?.data || []);
        cursor = (d && !Array.isArray(d) && (d.cursor || d.next_cursor)) || data?.cursor || '';
        if (!jobs.length) break;
        for (const j of jobs) {
          const salary = j.job_min_salary && /year/i.test(j.job_salary_period || '')
            ? { min: j.job_min_salary, max: j.job_max_salary || j.job_min_salary, currency: j.job_salary_currency || (m.country === 'gb' ? 'GBP' : m.country === 'us' ? 'USD' : 'EUR') } : null;
          const loc = j.job_is_remote
            ? `Remote${j.job_country ? ` (${j.job_country})` : ''}`
            : [j.job_city, j.job_country === 'US' ? j.job_state : '', titleCase(countryName(j.job_country || m.country))].filter(Boolean).join(', ') || m.where || '';
          const publisher = j.job_publisher || 'Google Jobs';
          out.push(build({
            source: publisher, sourceUrl: '', company: j.employer_name, title: j.job_title, location: loc,
            isRemote: !!j.job_is_remote || !!m.remote, countries: j.job_country ? [countryName(j.job_country)] : null,
            url: j.job_apply_link, posted: j.job_posted_at_datetime_utc || null,
            text: j.job_description, salary, type: j.job_employment_type,
          }));
        }
        await sleep(400);
      }
    }
  }
  log(`jsearch: ${requests} requests used`);
  return out;
}

const COUNTRY_NAMES = { US: 'united states', GB: 'united kingdom', UK: 'united kingdom', DE: 'germany', FR: 'france', NL: 'netherlands', ES: 'spain', IT: 'italy', IE: 'ireland', PL: 'poland', AT: 'austria', CH: 'switzerland', BE: 'belgium', SE: 'sweden', DK: 'denmark', PT: 'portugal' };
const titleCase = (t) => String(t).replace(/\b\w/g, (c) => c.toUpperCase());
const countryName = (code) => COUNTRY_NAMES[String(code).toUpperCase()] || String(code);

// Adzuna (free official API). Terms require a "Jobs by Adzuna" credit, shown on each listing.
async function adzuna(cfg) {
  const id = process.env.ADZUNA_APP_ID, key = process.env.ADZUNA_APP_KEY;
  if (!id || !key) { log('adzuna: skipped (no key yet)'); return []; }
  const currency = { us: 'USD', gb: 'GBP', ch: 'CHF', pl: 'PLN' };
  const out = [];
  for (const country of cfg.countries) {
    for (const q of cfg.queries) {
      for (let page = 1; page <= (cfg.pagesPerQuery || 1); page++) {
        const params = new URLSearchParams({
          app_id: id, app_key: key, what: q, results_per_page: '50', max_days_old: String(cfg.maxDaysOld || 10),
          sort_by: 'date', 'content-type': 'application/json',
        });
        let data;
        try { data = await getJson(`https://api.adzuna.com/v1/api/jobs/${country}/search/${page}?${params}`); }
        catch (e) { failed.push(`adzuna:${country}:${q}`); break; }
        const jobs = data?.results || [];
        for (const j of jobs) {
          const predicted = String(j.salary_is_predicted) === '1';
          const salary = !predicted && j.salary_min ? { min: j.salary_min, max: j.salary_max || j.salary_min, currency: currency[country] || 'EUR' } : null;
          const area = j.location?.area || [];
          const loc = j.location?.display_name || area.join(', ');
          out.push(build({
            source: 'Adzuna', sourceUrl: 'https://www.adzuna.com', company: j.company?.display_name, title: j.title,
            location: `${loc}${area[0] && !loc.includes(area[0]) ? `, ${area[0]}` : ''}`,
            countries: [countryName(country)],
            url: j.redirect_url, posted: j.created, text: j.description, salary,
            type: j.contract_time ? j.contract_time.replace('_', '-') : '',
          }));
        }
        if (jobs.length < 50) break;
        await sleep(2500); // stay well inside Adzuna's per-minute limit
      }
    }
  }
  return out;
}

// --- Courses: pick the most relevant course for each job -----------------------
let COURSES = {};
function matchCourse(title, category) {
  const t = title.toLowerCase();
  let best = null, bestScore = 0;
  for (const [cat, list] of Object.entries(COURSES)) {
    if (!Array.isArray(list)) continue;
    for (const c of list) {
      const score = (c.keywords || []).reduce((n, k) => n + (t.includes(k.toLowerCase()) ? k.length : 0), 0) + (cat === category ? 1 : 0);
      if (score > bestScore) { best = c; bestScore = score; }
    }
  }
  return best?.id || (COURSES[category]?.[0]?.id ?? '');
}

// --- Main --------------------------------------------------------------------

async function main() {
  const sources = JSON.parse(await readFile(join(ROOT, 'scripts', 'sources.json'), 'utf8'));
  FILTERS = { ...FILTERS, ...(sources.filters || {}) };
  COURSES = JSON.parse(await readFile(join(ROOT, 'data', 'courses.json'), 'utf8')).courses || {};
  let previous = { jobs: [] };
  try { previous = JSON.parse(await readFile(OUT, 'utf8')); } catch {}
  const firstSeen = new Map(previous.jobs.map((j) => [j.id, j.firstSeen]));

  const all = [];
  const run = async (label, fn) => {
    try { const r = (await fn()).filter(Boolean); all.push(...r); log(`${label}: ${r.length} matching jobs`); }
    catch (e) { failed.push(label); log(`${label}: FAILED (${e.message})`); }
  };

  for (const t of sources.greenhouse || []) await run(`greenhouse:${t}`, () => greenhouse(t));
  for (const t of sources.lever || []) await run(`lever:${t}`, () => lever(t));
  for (const t of sources.ashby || []) await run(`ashby:${t}`, () => ashby(t));
  if (sources.himalayas?.enabled) await run('himalayas', () => himalayas(sources.himalayas));
  if (sources.jsearch?.enabled) await run('jsearch', () => jsearch(sources.jsearch));
  if (sources.adzuna?.enabled) await run('adzuna', () => adzuna(sources.adzuna));

  // De-duplicate (same company + title + location), prefer the company's own listing.
  const byKey = new Map();
  for (const j of all) {
    const key = slug(`${j.company.replace(/\b(inc|llc|ltd|limited|gmbh|plc|corp|corporation)\b\.?/gi, '')}|${j.title}|${j.regions.filter((r) => r !== 'remote').sort().join('+') || 'remote'}`);
    const prev = byKey.get(key);
    if (!prev || (j.topCompany && !prev.topCompany)) byKey.set(key, j);
  }

  const today = new Date().toISOString().slice(0, 10);
  const cutoff = Date.now() - MAX_AGE_DAYS * 864e5;
  let jobs = [...byKey.values()]
    .filter((j) => j.topCompany || !j.posted || new Date(j.posted).getTime() > cutoff)
    .map((j) => ({ ...j, firstSeen: firstSeen.get(j.id) || today }));

  // Best first: top companies, then higher salary, then newest.
  jobs.sort((a, b) => (b.topCompany - a.topCompany) || (b.salaryUsd - a.salaryUsd) || String(b.posted).localeCompare(String(a.posted)));
  jobs = jobs.slice(0, MAX_JOBS);

  // Safety net: if the sources were unreachable, keep last week's jobs instead of an empty site.
  if (jobs.length < 20 && previous.jobs.length > 100) {
    log(`Only ${jobs.length} jobs found (last time ${previous.jobs.length}). Keeping the old list.`);
    process.exit(1);
  }

  const out = {
    updatedAt: new Date().toISOString(),
    count: jobs.length,
    newThisWeek: jobs.filter((j) => j.firstSeen === today).length,
    jobs,
  };
  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(out));

  // Sitemap for Google/Bing: the main pages plus every job page, refreshed weekly.
  const SITE = 'https://rolewow.com';
  const esc = (u) => u.replace(/&/g, '&amp;');
  const urls = [
    `${SITE}/`, `${SITE}/interview.html`, `${SITE}/courses.html`, `${SITE}/privacy.html`, `${SITE}/terms.html`,
    ...jobs.map((j) => `${SITE}/job.html?id=${encodeURIComponent(j.id)}`),
  ].slice(0, 45000);
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.map((u, i) => `  <url><loc>${esc(u)}</loc><lastmod>${today}</lastmod>${i === 0 ? '<changefreq>weekly</changefreq>' : ''}</url>`).join('\n') +
    `\n</urlset>\n`;
  await writeFile(join(ROOT, 'sitemap.xml'), sitemap);
  log(`\nSaved ${out.count} jobs (${out.newThisWeek} new) to data/jobs.json`);
  if (failed.length) log(`Skipped (not found or failed): ${failed.join(', ')}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
