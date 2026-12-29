// Course data helpers shared by the jobs page, courses page and the /go.html redirect.
let cache;
export async function loadCourses() {
  if (!cache) cache = fetch("/data/courses.json").then((r) => r.json());
  return cache;
}

export function allCourses(data) {
  const out = [];
  for (const [category, list] of Object.entries(data.courses || {})) for (const c of list) out.push({ ...c, category });
  return out;
}

export function findCourse(data, id) {
  return allCourses(data).find((c) => c.id === id) || null;
}

// Turn a course page into an affiliate link using the provider's Impact tracking link
// (Impact's "u" parameter = the page to land on).
export function affiliateHref(data, course) {
  if (course.affiliateUrl) return course.affiliateUrl;
  const base = (data.affiliateLinks || {})[course.provider];
  if (!base) return course.url;
  try {
    const u = new URL(base);
    u.searchParams.set("u", course.url);
    return u.toString();
  } catch {
    return course.url;
  }
}

// Link that counts the click first, then forwards to the course.
export const goLink = (id, from = "") => `/go.html?c=${encodeURIComponent(id)}${from ? `&from=${encodeURIComponent(from)}` : ""}`;
