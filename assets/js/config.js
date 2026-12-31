// ============================================================================
//  ROLEWOW SETTINGS — the only file you need to edit (see README step 3).
// ============================================================================

// 1) Firebase: Firebase console > Project settings > Your apps > Web app > Config.
export const firebaseConfig = {
  apiKey: "AIzaSyDtBcyV8kgiygAU38jTb9Ly7Er0SY33s7c",
  authDomain: "rolewow.firebaseapp.com",
  projectId: "rolewow",
  storageBucket: "rolewow.firebasestorage.app",
  messagingSenderId: "97445890089",
  appId: "1:97445890089:web:39a1718ed02f86ca97b438",
};

// 2) Fraud Defense (reCAPTCHA Enterprise) key ID: protects the AI mock interview from
//    abuse. Google Cloud > Security > Fraud Defense > Keys; also added in Firebase App Check.
export const recaptchaSiteKey = "6Le13FUuAAAAAN7AjaU9H8DLJ8y7w2Nr_9305cxr";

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
  social: "Social Media & YouTube",
  content: "Editorial & Content",
  marketing: "Marketing",
  sales: "Sales",
  bd: "Business Development",
};
export const REGIONS = { us: "United States", uk: "United Kingdom", europe: "Europe", remote: "Remote" };
