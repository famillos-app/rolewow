// Shared helpers: decide a job's category, region and salary from its text.

export const CATEGORIES = {
  social: 'Social Media & YouTube',
  content: 'Editorial & Content',
  marketing: 'Marketing',
  sales: 'Sales',
  bd: 'Business Development',
};

export const REGIONS = { us: 'United States', uk: 'United Kingdom', europe: 'Europe', remote: 'Remote' };

// Order matters: the first match wins, so more specific roles come first.
const CATEGORY_RULES = [
  ['social', /\b(social media|social content|community (manager|lead|specialist|director)|creators? (partnerships?|marketing|manager|strategist|lead|growth|success)|influencer|tiktok|youtube|youtuber|instagram|paid social|social strategist|head of social|social (lead|manager|director)|video (producer|editor|strategist|lead|manager|creator|content|marketing|production)|channel (manager|strategist|growth|operations|lead)|audience (growth|development|engagement|strategist|strategy|manager|lead|editor)|subscriber growth|short[- ]form|shorts (producer|editor)|motion graphics|videographer|content creator)\b/i],
  ['bd', /\b(business development|biz ?dev|partnerships?|partner (manager|marketing|success)|alliances?|channel (manager|sales|partner))\b/i],
  ['content', /\b(content|editor|editorial|copywriter|copy writer|writer|journalist|reporter|communications|comms|public relations|\bpr\b|storyteller|producer, (video|podcast))\b/i],
  ['sales', /\b(sales|account executive|\bae\b|sdr|bdr|sales development|account manager|account director|revenue|deal desk|enterprise account)\b/i],
  ['marketing', /\b(marketing|marketer|growth|brand|seo|sem|demand gen(eration)?|lifecycle|crm|campaigns?|performance media|media buyer|go[- ]to[- ]market|gtm|events? manager)\b/i],
];

// Technical roles we never list, even if the title also says "marketing" etc.
const EXCLUDE = /\b(engineer|engineering|developer|software|data scientist|machine learning|\bml\b|devops|\bsre\b|architect|scientist|designer|technician|mechanic|nurse|driver|warehouse|it support|solutions consultant|security analyst)\b/i;
// Other roles that only mention sales/marketing words (e.g. "Recruiter, GTM", "Product Manager, Growth").
// Industry words in sales titles ("Account Executive, Financial Services") are fine and NOT excluded.
const EXCLUDE_ROLES = /\b(recruit(er|ing)?|sourcer|talent acquisition|product manager|program manager|project manager|strategic finance|finance (lead|manager|associate|partner|director|analyst)|gtm finance|fp&a|accountant|controller|brand design|design manager|grc|people partner|hrbp|data analyst|data science|analytics engineer|counsel|paralegal)\b/i;

export function categorize(title = '') {
  if (EXCLUDE.test(title) || EXCLUDE_ROLES.test(title)) return null;
  for (const [key, re] of CATEGORY_RULES) if (re.test(title)) return key;
  return null;
}

const US_STATES = 'AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY';
const US_RE = new RegExp(`(united states|\\busa?\\b|\\bu\\.s\\.|americas|north america|new york|nyc|san francisco|bay area|los angeles|seattle|austin|chicago|boston|denver|atlanta|miami|dallas|houston|portland|philadelphia|san diego|washington,? d\\.?c|,\\s*(${US_STATES})\\b)`, 'i');
const UK_RE = /(united kingdom|\buk\b|\bu\.k\.|great britain|england|scotland|wales|northern ireland|london|manchester|edinburgh|bristol|birmingham|leeds|glasgow|liverpool|belfast|cardiff|brighton)/i;
const EU_RE = /(europe|\beu\b|emea|ireland|dublin|germany|berlin|munich|hamburg|france|paris|spain|madrid|barcelona|portugal|lisbon|netherlands|amsterdam|belgium|brussels|italy|milan|rome|sweden|stockholm|denmark|copenhagen|norway|oslo|finland|helsinki|poland|warsaw|krakow|austria|vienna|switzerland|zurich|geneva|czech|prague|greece|athens|romania|bucharest|hungary|budapest|estonia|tallinn|latvia|lithuania|luxembourg|croatia|bulgaria|slovakia|slovenia)/i;
const REMOTE_RE = /(remote|anywhere|distributed|work from home|wfh|worldwide|global)/i;
// If a remote role is only open to these places, it isn't for our audience.
const OTHER_RE = /(india|bangalore|bengaluru|mumbai|delhi|hyderabad|pune|brazil|são paulo|sao paulo|mexico|argentina|colombia|chile|peru|philippines|manila|singapore|japan|tokyo|korea|seoul|china|beijing|shanghai|hong kong|taiwan|australia|sydney|melbourne|new zealand|canada|toronto|vancouver|montreal|israel|tel aviv|uae|dubai|saudi|egypt|nigeria|kenya|south africa|indonesia|vietnam|thailand|malaysia|pakistan|turkey|istanbul|latam|apac|asia)/i;

const COUNTRY_TO_REGION = {
  'united states': 'us', usa: 'us', us: 'us',
  'united kingdom': 'uk', uk: 'uk', gb: 'uk', 'great britain': 'uk',
};
const EU_COUNTRIES = ['ireland','germany','france','spain','portugal','netherlands','belgium','italy','sweden','denmark','norway','finland','poland','austria','switzerland','czechia','czech republic','greece','romania','hungary','estonia','latvia','lithuania','luxembourg','croatia','bulgaria','slovakia','slovenia','iceland','malta','cyprus'];

// Returns a list like ['us','remote'], or [] if the job is outside our markets.
export function regionsFor(location = '', { isRemote = false, countries = null } = {}) {
  const loc = String(location || '');
  const out = new Set();
  if (US_RE.test(loc)) out.add('us');
  if (UK_RE.test(loc)) out.add('uk');
  if (EU_RE.test(loc)) out.add('europe');
  const remote = isRemote || REMOTE_RE.test(loc);

  if (Array.isArray(countries) && countries.length) {
    for (const c of countries) {
      const n = String(c).toLowerCase().trim();
      if (COUNTRY_TO_REGION[n]) out.add(COUNTRY_TO_REGION[n]);
      else if (EU_COUNTRIES.includes(n)) out.add('europe');
    }
  }

  if (remote) {
    // Remote but tied only to other places (e.g. "Remote - India"): skip it.
    const tiedElsewhere = out.size === 0 && (OTHER_RE.test(loc) || (Array.isArray(countries) && countries.length > 0));
    if (tiedElsewhere) return [];
    out.add('remote');
  }
  return [...out];
}

// Rough conversion so salaries can be compared and filtered. Update now and then.
export const TO_USD = { USD: 1, GBP: 1.27, EUR: 1.08, CHF: 1.13, SEK: 0.095, DKK: 0.145, NOK: 0.093, PLN: 0.25 };

function toNumber(raw, hasK) {
  let n = parseFloat(String(raw).replace(/,/g, ''));
  if (Number.isNaN(n)) return null;
  if (hasK) n *= 1000;
  return n;
}

// Finds a yearly salary range like "$120,000 - $150,000" or "£60k–£75k" in text.
export function parseSalary(text = '') {
  if (!text) return null;
  const t = String(text).replace(/&nbsp;|\u00a0/g, ' ');
  const re = /([$£€])\s?(\d{2,3}(?:[,.]\d{3})+|\d{2,3}(?:\.\d)?)\s?([kK])?\s*(?:-|–|—|to)\s*(?:[$£€]|USD|GBP|EUR)?\s?(\d{2,3}(?:[,.]\d{3})+|\d{2,3}(?:\.\d)?)\s?([kK])?/;
  const m = t.match(re);
  if (!m) return null;
  const currency = { $: 'USD', '£': 'GBP', '€': 'EUR' }[m[1]];
  const fix = (s) => s.replace(/\.(\d{3})/g, ',$1'); // "120.000" (EU style) -> "120,000"
  let min = toNumber(fix(m[2]), !!(m[3] || m[5]));
  let max = toNumber(fix(m[4]), !!m[5]);
  if (!min || !max) return null;
  if (min < 1000 && max >= 1000) min *= 1000; // "$120 - $150k"
  if (min < 15000 || max > 2000000 || max < min) return null; // hourly or nonsense
  return { min: Math.round(min), max: Math.round(max), currency };
}

export function salaryUsd(s) {
  if (!s) return 0;
  return Math.round((s.max || s.min || 0) * (TO_USD[s.currency] || 1));
}

export function formatSalary(s) {
  if (!s) return '';
  const sym = { USD: '$', GBP: '£', EUR: '€' }[s.currency] || `${s.currency} `;
  const k = (n) => `${sym}${Math.round(n / 1000)}k`;
  return s.min && s.max && s.min !== s.max ? `${k(s.min)}–${k(s.max)}` : k(s.max || s.min);
}

export function stripHtml(html = '') {
  return String(html)
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&[a-z]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function snippet(text = '', len = 260) {
  const t = String(text).trim();
  if (t.length <= len) return t;
  return t.slice(0, len).replace(/\s+\S*$/, '') + '…';
}

export function slug(s = '') {
  return String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
}
