// ============================================================================
//  ROLEWOW SETTINGS — the only file you need to edit (see README step 3).
// ============================================================================

// 1) Firebase: Firebase console > Project settings > Your apps > Web app > Config.
export const firebaseConfig = {
  apiKey: "PASTE_API_KEY",
  authDomain: "PASTE_PROJECT_ID.firebaseapp.com",
  projectId: "PASTE_PROJECT_ID",
  storageBucket: "PASTE_PROJECT_ID.firebasestorage.app",
  messagingSenderId: "PASTE_SENDER_ID",
  appId: "PASTE_APP_ID",
};

// 2) reCAPTCHA v3 site key (protects the AI mock interview from abuse, required by
//    Firebase AI Logic). Firebase console > App Check > Register your web app.
export const recaptchaSiteKey = "PASTE_RECAPTCHA_V3_SITE_KEY";

// 3) Site settings
export const site = {
  name: "RoleWow",
  url: "https://rolewow.com",
  contactEmail: "hello@rolewow.com",     // set up free forwarding (README step 6)
  company: "Asistos Ltd",                 // shown in the privacy policy and emails
  companyAddress: "London, United Kingdom",
};

// 4) AI mock interview
export const interview = {
  model: "gemini-3.8-flash",      // Gemini model used through Firebase AI Logic (free tier)
  questions: 6,                   // questions per mock interview
  freePerDay: 3,                  // mock interviews per user per day
  // When you start selling interviews with real interviewers, paste a Stripe
  // Payment Link here and the "Book a real interviewer" button will use it.
  humanInterviewPaymentLink: "",
};

export const CATEGORIES = {
  social: "Social Media",
  content: "Editorial & Content",
  marketing: "Marketing",
  sales: "Sales",
  bd: "Business Development",
};
export const REGIONS = { us: "United States", uk: "United Kingdom", europe: "Europe", remote: "Remote" };
