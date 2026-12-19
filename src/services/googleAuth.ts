import {initializeApp, getApps, getApp} from 'firebase/app';
import {
  Auth,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import {
  doc,
  Firestore,
  getDoc,
  getFirestore,
  initializeFirestore,
  setLogLevel,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const app =
  getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

function createFirebaseAuth(): Auth {
  try {
    // Omit popupRedirectResolver here so Firebase Auth does not proactively open
    // and ping __/auth/iframe on page load (especially on Safari/iOS/embedded previews),
    // which otherwise triggers auth/network-request-failed when the hidden iframe ping times out.
    return initializeAuth(app, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
      ],
    });
  } catch {
    return getAuth(app);
  }
}

export const auth = createFirebaseAuth();

// Suppress transient SDK OnlineStateTracker console.error noise; real app errors still log via handleFirestoreError.
setLogLevel('silent');

function createFirestoreDb(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreDb();

export const OWNER_ADMIN_EMAIL = 'g.fionne@gmail.com';
export const SCHOOL_DOMAIN = 'hmes.tp.edu.tw';
export const CLASS_403_ADMIN_EMAILS = [
  'g.fionne@gmail.com',
  'pes@hmes.tp.edu.tw',
] as const;

const provider = new GoogleAuthProvider();
provider.setCustomParameters({
  prompt: 'select_account',
});

// Combined Google Workspace scopes (Google Sheets database + Google Drive file upload)
export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
];
export const SHEETS_SCOPES = WORKSPACE_SCOPES;
for (const scope of WORKSPACE_SCOPES) {
  provider.addScope(scope);
}

// Clean Google provider with zero Workspace scopes for general teacher / member login
const studentProvider = new GoogleAuthProvider();
studentProvider.setCustomParameters({
  prompt: 'select_account',
});

// Dedicated Google provider hinting @hmes.tp.edu.tw for Ximen-only 領域社群 login
const ximenTeacherProvider = new GoogleAuthProvider();
ximenTeacherProvider.setCustomParameters({
  hd: SCHOOL_DOMAIN,
  prompt: 'select_account',
});

// Short-lived Workspace OAuth token cache (sessionStorage only, 50-minute TTL, strictly bound to Firebase user UID)
const WORKSPACE_TOKEN_STORAGE_KEY = 'pesmath_workspace_oauth_token_v1';
const WORKSPACE_TOKEN_TTL_MS = 50 * 60 * 1000;

interface StoredWorkspaceTokenPayload {
  token: string;
  uid: string;
  expiresAtMs: number;
}

function writeStoredWorkspaceToken(uid: string, token: string): void {
  if (typeof window === 'undefined' || !uid || !token) return;
  const payload: StoredWorkspaceTokenPayload = {
    token,
    uid,
    expiresAtMs: Date.now() + WORKSPACE_TOKEN_TTL_MS,
  };
  try {
    window.sessionStorage.setItem(
      WORKSPACE_TOKEN_STORAGE_KEY,
      JSON.stringify(payload),
    );
  } catch {
    // ignore storage errors
  }
  try {
    window.localStorage.removeItem(WORKSPACE_TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function readStoredWorkspaceToken(uid: string): string | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    window.localStorage.removeItem(WORKSPACE_TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
  try {
    const raw = window.sessionStorage.getItem(WORKSPACE_TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredWorkspaceTokenPayload>;
    if (
      typeof parsed.token === 'string' &&
      parsed.token &&
      parsed.uid === uid &&
      typeof parsed.expiresAtMs === 'number' &&
      parsed.expiresAtMs > Date.now()
    ) {
      return parsed.token;
    }
  } catch {
    // ignore malformed storage
  }
  return null;
}

function clearStoredWorkspaceToken(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(WORKSPACE_TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
  try {
    window.localStorage.removeItem(WORKSPACE_TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

let cachedAccessToken: string | null = null;
let isSigningIn = false;
let lastSignInAttemptAtMs = 0;

if (typeof window !== 'undefined') {
  // Guard against dangling internal promise rejections from gapi.iframes' context.open
  // callback while a popup sign-in is active or within PING_TIMEOUT after it settles.
  window.addEventListener('unhandledrejection', (event) => {
    if (!isSigningIn && Date.now() - lastSignInAttemptAtMs > 20000) return;
    const reason = event.reason as {name?: unknown; code?: unknown} | null;
    if (
      reason &&
      reason.name === 'FirebaseError' &&
      reason.code === 'auth/network-request-failed'
    ) {
      event.preventDefault();
    }
  });
}

export function isOwnerAdminEmail(email?: string | null): boolean {
  return (email ?? '').trim().toLowerCase() === OWNER_ADMIN_EMAIL;
}

export function isClass403AdminEmail(email?: string | null): boolean {
  const normalized = (email ?? '').trim().toLowerCase();
  return (CLASS_403_ADMIN_EMAILS as readonly string[]).includes(normalized);
}

// Ximen student accounts start with "hmes" or "s" followed by 6 digits starting with "1"
export const HMES_STUDENT_EMAIL_REGEX = /^(hmes|s)1\d{5}@hmes\.tp\.edu\.tw$/i;

export function isHmesStudentEmail(email?: string | null): boolean {
  const normalized = (email ?? '').trim().toLowerCase();
  return HMES_STUDENT_EMAIL_REGEX.test(normalized);
}

export function isHmesSchoolEmail(email?: string | null): boolean {
  const normalized = (email ?? '').trim().toLowerCase();
  if (!/^[^@]+@hmes\.tp\.edu\.tw$/.test(normalized)) return false;
  return !isHmesStudentEmail(normalized);
}

export function formatStudentAccountBlockedMessage(email: string): string {
  return `偵測到學生帳號（${email}），這裡只能西門教師登入，請切換為教師 Google 帳號重試。`;
}

export function isSchoolMemberAuthorized(
  user: User | null,
  isTeacherAdmin: boolean,
): boolean {
  if (!user || !user.emailVerified) return false;
  if (isTeacherAdmin) return true;
  if (!user.email) return false;
  if (isHmesStudentEmail(user.email)) return false;
  return true;
}

export function isXimenTeacherAuthorized(
  user: User | null,
  isTeacherAdmin: boolean,
): boolean {
  if (!user || !user.emailVerified) return false;
  return isTeacherAdmin || isHmesSchoolEmail(user.email);
}

export async function checkIsTeacherAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (isOwnerAdminEmail(user.email)) return true;
  if (isHmesStudentEmail(user.email)) return false;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void,
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (!cachedAccessToken && !isSigningIn) {
        const restored = readStoredWorkspaceToken(user.uid);
        if (restored) {
          cachedAccessToken = restored;
        }
      }
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        clearStoredWorkspaceToken();
        onAuthFailure?.(user);
      }
    } else {
      cachedAccessToken = null;
      clearStoredWorkspaceToken();
      onAuthFailure?.(null);
    }
  });
};

export const googleSignIn = async (): Promise<{
  user: User;
  accessToken: string;
} | null> => {
  try {
    isSigningIn = true;
    lastSignInAttemptAtMs = Date.now();
    const activeEmail = auth.currentUser?.email?.trim();
    const popupProvider = activeEmail
      ? (() => {
          const hintProvider = new GoogleAuthProvider();
          hintProvider.setCustomParameters({
            login_hint: activeEmail,
          });
          for (const scope of WORKSPACE_SCOPES) {
            hintProvider.addScope(scope);
          }
          return hintProvider;
        })()
      : provider;
    const result = await signInWithPopup(
      auth,
      popupProvider,
      browserPopupRedirectResolver,
    );
    if (
      result.user.email &&
      !isOwnerAdminEmail(result.user.email) &&
      isHmesStudentEmail(result.user.email)
    ) {
      const attemptedEmail = result.user.email;
      await auth.signOut();
      cachedAccessToken = null;
      clearStoredWorkspaceToken();
      throw new Error(formatStudentAccountBlockedMessage(attemptedEmail));
    }
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('未能取得 Google Workspace 授權存取權杖，請再試一次。');
    }
    cachedAccessToken = credential.accessToken;
    writeStoredWorkspaceToken(result.user.uid, cachedAccessToken);
    return {user: result.user, accessToken: cachedAccessToken};
  } finally {
    isSigningIn = false;
    lastSignInAttemptAtMs = Date.now();
  }
};

export const schoolGoogleSignIn = async (): Promise<User> => {
  try {
    isSigningIn = true;
    lastSignInAttemptAtMs = Date.now();
    const result = await signInWithPopup(
      auth,
      studentProvider,
      browserPopupRedirectResolver,
    );
    const signedUser = result.user;

    if (!signedUser.emailVerified || !signedUser.email) {
      await auth.signOut();
      cachedAccessToken = null;
      clearStoredWorkspaceToken();
      throw new Error(
        '此帳號尚未完成 Google 電子郵件驗證，請使用已驗證的 Google 帳號重新登入。',
      );
    }

    const isAdmin = await checkIsTeacherAdmin(signedUser);
    if (!isAdmin && isHmesStudentEmail(signedUser.email)) {
      const attemptedEmail = signedUser.email;
      await auth.signOut();
      cachedAccessToken = null;
      clearStoredWorkspaceToken();
      throw new Error(formatStudentAccountBlockedMessage(attemptedEmail));
    }

    const existingToken = readStoredWorkspaceToken(signedUser.uid);
    if (existingToken) {
      cachedAccessToken = existingToken;
    } else {
      cachedAccessToken = null;
      clearStoredWorkspaceToken();
    }
    return signedUser;
  } finally {
    isSigningIn = false;
    lastSignInAttemptAtMs = Date.now();
  }
};

export const ximenTeacherGoogleSignIn = async (): Promise<User> => {
  try {
    isSigningIn = true;
    lastSignInAttemptAtMs = Date.now();
    const result = await signInWithPopup(
      auth,
      ximenTeacherProvider,
      browserPopupRedirectResolver,
    );
    const signedUser = result.user;

    if (!signedUser.emailVerified || !signedUser.email) {
      await auth.signOut();
      cachedAccessToken = null;
      clearStoredWorkspaceToken();
      throw new Error(
        '此帳號尚未完成 Google 電子郵件驗證，請使用已驗證的西門教師帳號（@hmes.tp.edu.tw）重試。',
      );
    }

    const isAdmin = await checkIsTeacherAdmin(signedUser);
    if (!isAdmin && isHmesStudentEmail(signedUser.email)) {
      const attemptedEmail = signedUser.email;
      await auth.signOut();
      cachedAccessToken = null;
      clearStoredWorkspaceToken();
      throw new Error(formatStudentAccountBlockedMessage(attemptedEmail));
    }

    if (!isAdmin && !isHmesSchoolEmail(signedUser.email)) {
      const attemptedEmail = signedUser.email;
      await auth.signOut();
      cachedAccessToken = null;
      clearStoredWorkspaceToken();
      throw new Error(
        `「領域社群」僅限西門國小教師（@hmes.tp.edu.tw）登入開啟；您選擇的帳號為 ${attemptedEmail}，請切換為西門教師 Google 帳號重試。`,
      );
    }

    const existingToken = readStoredWorkspaceToken(signedUser.uid);
    if (existingToken) {
      cachedAccessToken = existingToken;
    } else {
      cachedAccessToken = null;
      clearStoredWorkspaceToken();
    }
    return signedUser;
  } finally {
    isSigningIn = false;
    lastSignInAttemptAtMs = Date.now();
  }
};

// Dedicated login for Scratch Gallery asset browsing/downloading (allows student accounts without granting teacher status)
export const studentGoogleSignIn = async (): Promise<User> => {
  try {
    isSigningIn = true;
    lastSignInAttemptAtMs = Date.now();
    const result = await signInWithPopup(
      auth,
      studentProvider,
      browserPopupRedirectResolver,
    );
    const signedUser = result.user;

    if (!signedUser.emailVerified || !signedUser.email) {
      await auth.signOut();
      cachedAccessToken = null;
      clearStoredWorkspaceToken();
      throw new Error(
        '此帳號尚未完成 Google 電子郵件驗證，請使用已驗證的 Google 帳號重新登入。',
      );
    }

    cachedAccessToken = null;
    clearStoredWorkspaceToken();
    return signedUser;
  } finally {
    isSigningIn = false;
    lastSignInAttemptAtMs = Date.now();
  }
};

export const getAccessToken = (): string | null => cachedAccessToken;

export const clearAccessToken = (): void => {
  cachedAccessToken = null;
  clearStoredWorkspaceToken();
};

export const logout = async (): Promise<void> => {
  await auth.signOut();
  cachedAccessToken = null;
  clearStoredWorkspaceToken();
};
