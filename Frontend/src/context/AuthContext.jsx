import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from "firebase/auth";
import { auth, createGoogleProvider, isFirebaseConfigured } from "../lib/firebase";
import { authApi } from "../lib/api";

const AuthContext = createContext(null);

function isGoogleAccount(fbUser) {
  return Boolean(fbUser?.providerData?.some((p) => p.providerId === "google.com"));
}

function isUnverifiedApiError(err) {
  const status = err?.response?.status;
  const authCode = err?.response?.headers?.["x-auth-code"];
  const detail = String(err?.response?.data?.detail || "");
  return (
    status === 403 &&
    (authCode === "EMAIL_NOT_VERIFIED" || detail.toLowerCase().includes("email verification required"))
  );
}

function formatFirebaseAuthError(err) {
  const code = err?.code || "";
  switch (code) {
    case "auth/email-already-in-use":
      return "An account with this email already exists. Please log in instead.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Invalid email or password.";
    case "auth/weak-password":
      return "Password must be at least 6 characters.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment before trying again.";
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "Google sign-in was cancelled before an account was selected.";
    case "auth/popup-blocked":
      return "Popup was blocked by your browser. Please allow popups for this site and try again.";
    case "auth/account-exists-with-different-credential":
      return "An account already exists with this email using a different sign-in method.";
    default:
      return err?.response?.data?.detail || err?.message || "Authentication failed. Please try again.";
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [pendingGoogleAccount, setPendingGoogleAccount] = useState(null);
  const [pendingVerification, setPendingVerification] = useState(null);
  const selectingGoogleRef = useRef(false);
  const signupFlowRef = useRef(false);

  const ensureFirebaseReady = () => {
    if (!isFirebaseConfigured || !auth) {
      throw new Error("Authentication service is currently unavailable. Please contact support.");
    }
  };

  const refreshProfile = useCallback(async () => {
    const profile = await authApi.getProfile();
    setUser(profile);
    return profile;
  }, []);

  useEffect(() => {
    let active = true;

    if (!isFirebaseConfigured || !auth) {
      setUser(null);
      setLoading(false);
      return undefined;
    }

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      if (selectingGoogleRef.current || signupFlowRef.current) {
        setLoading(false);
        return;
      }
      if (!fbUser) {
        setUser(null);
        setPendingVerification(null);
        setLoading(false);
        return;
      }

      if (!fbUser.emailVerified && !isGoogleAccount(fbUser)) {
        if (active) {
          setUser(null);
          setPendingVerification((prev) =>
            prev?.uid === fbUser.uid
              ? prev
              : {
                  uid: fbUser.uid,
                  email: fbUser.email || "",
                  fullName: fbUser.displayName || "Student",
                }
          );
          setLoading(false);
        }
        return;
      }

      try {
        const profile = await authApi.syncFirebaseUser({});
        if (active) {
          setPendingVerification(null);
          setUser(profile);
        }
      } catch (err) {
        if (!active) return;
        if (isUnverifiedApiError(err)) {
          setUser(null);
          setPendingVerification({
            uid: fbUser.uid,
            email: fbUser.email || "",
            fullName: fbUser.displayName || "Student",
          });
        } else {
          setUser(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const registerWithEmail = async ({ email, password, fullName, gradeOrMajor, learningGoal }) => {
    ensureFirebaseReady();
    signupFlowRef.current = true;
    try {
      let fbUser = null;
      try {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        fbUser = cred.user;
      } catch (createErr) {
        if (createErr?.code !== "auth/email-already-in-use") {
          throw createErr;
        }
        let existingCred;
        try {
          existingCred = await signInWithEmailAndPassword(auth, email, password);
        } catch {
          throw new Error("An account with this email already exists. Please log in or reset your password.");
        }
        if (existingCred.user.emailVerified || isGoogleAccount(existingCred.user)) {
          await signOut(auth);
          throw new Error("An account with this email already exists. Please log in instead.");
        }
        fbUser = existingCred.user;
      }

      if (fullName && fbUser.displayName !== fullName) {
        await updateProfile(fbUser, { displayName: fullName });
      }
      const idToken = await fbUser.getIdToken(true);
      setPendingGoogleAccount(null);
      setUser(null);

      try {
        const otpRes = await authApi.sendSignupOtp(
          {
            full_name: fullName,
            grade_or_major: gradeOrMajor,
            learning_goal: learningGoal,
          },
          idToken
        );
        if (otpRes.status === "already_verified") {
          const profile = await authApi.syncFirebaseUser({}, idToken);
          setPendingVerification(null);
          setUser(profile);
          return { requiresOtp: false, user: profile };
        }
        const pending = {
          uid: fbUser.uid,
          email: fbUser.email || email,
          fullName,
          expiresInSeconds: otpRes.expires_in_seconds ?? 300,
          cooldownSeconds: otpRes.cooldown_seconds ?? 60,
          sendError: "",
        };
        setPendingVerification(pending);
        return { requiresOtp: true, ...pending };
      } catch (otpErr) {
        const sendError = formatFirebaseAuthError(otpErr);
        const retryAfter = Number(otpErr?.response?.headers?.["retry-after"] || 0);
        const pending = {
          uid: fbUser.uid,
          email: fbUser.email || email,
          fullName,
          expiresInSeconds: 0,
          cooldownSeconds: retryAfter > 0 ? retryAfter : 0,
          sendError,
        };
        setPendingVerification(pending);
        return { requiresOtp: true, ...pending };
      }
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    } finally {
      signupFlowRef.current = false;
    }
  };

  const loginWithEmail = async ({ email, password }) => {
    ensureFirebaseReady();
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      const idToken = await cred.user.getIdToken(true);

      if (!cred.user.emailVerified && !isGoogleAccount(cred.user)) {
        const otpStatus = await authApi.getOtpStatus(idToken).catch(() => null);
        if (!otpStatus?.email_verified) {
          let sendError = "";
          let expiresInSeconds = otpStatus?.expires_in_remaining ?? 0;
          let cooldownSeconds = otpStatus?.cooldown_remaining ?? 0;
          if (!otpStatus?.has_active_otp && cooldownSeconds === 0) {
            try {
              const sent = await authApi.sendSignupOtp({}, idToken);
              expiresInSeconds = sent.expires_in_seconds ?? 300;
              cooldownSeconds = sent.cooldown_seconds ?? 60;
            } catch (sendErr) {
              sendError = formatFirebaseAuthError(sendErr);
            }
          }
          setUser(null);
          setPendingGoogleAccount(null);
          setPendingVerification({
            uid: cred.user.uid,
            email: cred.user.email || email,
            fullName: cred.user.displayName || "Student",
            expiresInSeconds,
            cooldownSeconds,
            sendError,
          });
          const verifyErr = new Error("Please verify your email address with the 6-digit OTP to continue.");
          verifyErr.code = "EMAIL_NOT_VERIFIED";
          throw verifyErr;
        }
      }

      const profile = await authApi.syncFirebaseUser({}, idToken);
      setPendingGoogleAccount(null);
      setPendingVerification(null);
      setUser(profile);
      return profile;
    } catch (err) {
      if (err?.code === "EMAIL_NOT_VERIFIED") {
        throw err;
      }
      if (isUnverifiedApiError(err) && auth.currentUser) {
        const verifyErr = new Error("Please verify your email address with the 6-digit OTP to continue.");
        verifyErr.code = "EMAIL_NOT_VERIFIED";
        throw verifyErr;
      }
      throw new Error(formatFirebaseAuthError(err));
    }
  };

  const verifyEmailOtp = async (otp) => {
    ensureFirebaseReady();
    if (!auth.currentUser) {
      throw new Error("Your verification session expired. Please log in again.");
    }
    try {
      const idToken = await auth.currentUser.getIdToken();
      const result = await authApi.verifySignupOtp(otp, idToken);
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      return result;
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    }
  };

  const completeEmailVerification = async (verifiedUser = null) => {
    setPendingVerification(null);
    if (verifiedUser) {
      setUser(verifiedUser);
      return verifiedUser;
    }
    return refreshProfile();
  };

  const resendEmailOtp = async () => {
    ensureFirebaseReady();
    if (!auth.currentUser) {
      throw new Error("Your verification session expired. Please log in again.");
    }
    try {
      const idToken = await auth.currentUser.getIdToken();
      const res = await authApi.resendSignupOtp(idToken);
      setPendingVerification((prev) => ({
        ...(prev || {
          uid: auth.currentUser.uid,
          email: auth.currentUser.email || "",
          fullName: auth.currentUser.displayName || "Student",
        }),
        expiresInSeconds: res.expires_in_seconds ?? 300,
        cooldownSeconds: res.cooldown_seconds ?? 60,
        sendError: "",
      }));
      return res;
    } catch (err) {
      const msg = formatFirebaseAuthError(err);
      const retryAfter = Number(err?.response?.headers?.["retry-after"] || 0);
      const error = new Error(msg);
      if (retryAfter > 0) error.retryAfter = retryAfter;
      throw error;
    }
  };

  const fetchOtpStatus = useCallback(async () => {
    if (!isFirebaseConfigured || !auth?.currentUser) return null;
    const idToken = await auth.currentUser.getIdToken();
    return authApi.getOtpStatus(idToken);
  }, []);

  const clearPendingVerification = async () => {
    setPendingVerification(null);
    if (isFirebaseConfigured && auth?.currentUser && !user) {
      await signOut(auth);
    }
  };

  const sendPasswordReset = async (email) => {
    ensureFirebaseReady();
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      if (err?.code === "auth/user-not-found") {
        throw new Error("No account was found with that email address.");
      }
      throw new Error(formatFirebaseAuthError(err));
    }
  };

  const selectGoogleAccount = async () => {
    ensureFirebaseReady();
    selectingGoogleRef.current = true;
    try {
      const provider = createGoogleProvider();
      const result = await signInWithPopup(auth, provider);
      const fbUser = result.user;
      const selected = {
        uid: fbUser.uid,
        email: fbUser.email || "",
        displayName: fbUser.displayName || fbUser.email?.split("@")[0] || "Student",
        photoURL: fbUser.photoURL || "",
      };
      setPendingGoogleAccount(selected);
      return selected;
    } catch (err) {
      if (!auth.currentUser) {
        selectingGoogleRef.current = false;
        setPendingGoogleAccount(null);
      }
      throw new Error(formatFirebaseAuthError(err));
    }
  };

  const confirmGoogleAccount = async (overrides = {}) => {
    ensureFirebaseReady();
    if (!auth.currentUser) {
      throw new Error("Please select a Google account first.");
    }
    try {
      const idToken = await auth.currentUser.getIdToken(true);
      const profile = await authApi.syncFirebaseUser(overrides, idToken);
      selectingGoogleRef.current = false;
      setPendingGoogleAccount(null);
      setPendingVerification(null);
      setUser(profile);
      return profile;
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    }
  };

  const cancelGoogleSelection = async () => {
    selectingGoogleRef.current = false;
    setPendingGoogleAccount(null);
    if (isFirebaseConfigured && auth?.currentUser && !user) {
      await signOut(auth);
    }
  };

  const logout = async () => {
    selectingGoogleRef.current = false;
    signupFlowRef.current = false;
    setPendingGoogleAccount(null);
    setPendingVerification(null);
    if (isFirebaseConfigured && auth) {
      await signOut(auth);
    }
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        loading,
        pendingGoogleAccount,
        pendingVerification,
        registerWithEmail,
        loginWithEmail,
        verifyEmailOtp,
        completeEmailVerification,
        resendEmailOtp,
        fetchOtpStatus,
        clearPendingVerification,
        sendPasswordReset,
        selectGoogleAccount,
        confirmGoogleAccount,
        cancelGoogleSelection,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
