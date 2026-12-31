// Firebase setup + sign-in, used by every page.
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut as fbSignOut,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, updateProfile,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, addDoc, collection, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app-check.js";
import { firebaseConfig, recaptchaSiteKey } from "./config.js";

export const configured = !String(firebaseConfig.apiKey).startsWith("PASTE");
export let app = null, auth = null, db = null;

if (configured) {
  app = initializeApp(firebaseConfig);
  if (!String(recaptchaSiteKey).startsWith("PASTE")) {
    if (location.hostname === "localhost" || location.hostname === "127.0.0.1") self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(recaptchaSiteKey), isTokenAutoRefreshEnabled: true });
  }
  auth = getAuth(app);
  db = getFirestore(app);
}

export let currentUser = null;
let resolved = false;
const listeners = [];
export function onUser(fn) {
  listeners.push(fn);
  if (!configured || resolved) fn(currentUser);
}
if (configured) {
  onAuthStateChanged(auth, async (u) => {
    currentUser = u;
    resolved = true;
    if (u) {
      // Create the user's profile document the first time they sign in.
      const ref = doc(db, "users", u.uid);
      try {
        const snap = await getDoc(ref);
        if (!snap.exists()) await setDoc(ref, { email: u.email, name: u.displayName || "", saved: [], createdAt: serverTimestamp() });
      } catch (e) { console.warn(e); }
    }
    listeners.forEach((fn) => fn(u));
  });
}

export const signInGoogle = () => signInWithPopup(auth, new GoogleAuthProvider());
export const signInEmail = (e, p) => signInWithEmailAndPassword(auth, e, p);
export async function signUpEmail(name, e, p) {
  const cred = await createUserWithEmailAndPassword(auth, e, p);
  if (name) await updateProfile(cred.user, { displayName: name });
  return cred;
}
export const resetPassword = (e) => sendPasswordResetEmail(auth, e);
export const signOut = () => fbSignOut(auth);

// Count a click so we can see demand (courses, apply, interviews).
export function track(type, item, category = "") {
  if (!configured) return;
  addDoc(collection(db, "clicks"), {
    type, item: String(item).slice(0, 290), category, page: location.pathname,
    ts: serverTimestamp(), ...(currentUser ? { uid: currentUser.uid } : {}),
  }).catch(() => {});
}

// Newsletter signup (works signed in or not).
export async function subscribe(email, categories, regions, source = "site") {
  if (!configured) throw new Error("The site isn't connected to Firebase yet.");
  const data = { email: email.trim().toLowerCase(), categories, regions, active: true, createdAt: serverTimestamp(), source };
  if (currentUser) {
    await setDoc(doc(db, "subscribers", currentUser.uid), { ...data, uid: currentUser.uid });
  } else {
    await addDoc(collection(db, "subscribers"), data);
  }
}

export { doc, getDoc, setDoc, updateDoc, addDoc, collection, serverTimestamp };

export function friendlyError(e) {
  const code = e?.code || "";
  const map = {
    "auth/invalid-credential": "Wrong email or password.",
    "auth/wrong-password": "Wrong email or password.",
    "auth/user-not-found": "No account with that email yet — try creating one.",
    "auth/email-already-in-use": "There's already an account with that email. Try signing in.",
    "auth/weak-password": "Please use at least 6 characters for your password.",
    "auth/invalid-email": "That email address doesn't look right.",
    "auth/popup-closed-by-user": "The Google window was closed before finishing.",
    "auth/too-many-requests": "Too many tries. Please wait a minute and try again.",
    "permission-denied": "Something went wrong saving that. Please try again.",
  };
  return map[code] || e?.message || "Something went wrong. Please try again.";
}
