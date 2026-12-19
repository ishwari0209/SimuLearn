import { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from "firebase/auth";
import { auth, googleProvider, isFirebaseEnabled } from "../lib/firebase";
import { authApi, getStoredToken, setStoredToken } from "../lib/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authMode, setAuthMode] = useState(isFirebaseEnabled ? "firebase" : "local-dev");

  const refreshProfile = useCallback(async () => {
    const profile = await authApi.getProfile();
    setUser(profile);
    return profile;
  }, []);

  useEffect(() => {
    let active = true;

    if (isFirebaseEnabled && auth) {
      const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
        if (!active) return;
        if (!fbUser) {
          setUser(null);
          setLoading(false);
          return;
        }
        try {
          const profile = await authApi.syncFirebaseUser({});
          if (active) setUser(profile);
        } catch {
          if (active) setUser(null);
        } finally {
          if (active) setLoading(false);
        }
      });
      return () => {
        active = false;
        unsubscribe();
      };
    }

    const token = getStoredToken();
    if (!token) {
      setLoading(false);
      return;
    }

    authApi
      .getProfile()
      .then((profile) => {
        if (active) {
          setUser(profile);
          setAuthMode("local-dev");
        }
      })
      .catch(() => {
        setStoredToken(null);
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const registerWithEmail = async ({ email, password, fullName, gradeOrMajor, learningGoal }) => {
    if (isFirebaseEnabled && auth) {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName: fullName });
      const profile = await authApi.syncFirebaseUser({
        full_name: fullName,
        grade_or_major: gradeOrMajor,
        learning_goal: learningGoal,
      });
      setUser(profile);
      setAuthMode("firebase");
      return profile;
    }

    const data = await authApi.registerLocal({
      email,
      password,
      full_name: fullName,
      grade_or_major: gradeOrMajor,
      learning_goal: learningGoal,
    });
    setStoredToken(data.access_token);
    setUser(data.user);
    setAuthMode("local-dev");
    return data.user;
  };

  const loginWithEmail = async ({ email, password }) => {
    if (isFirebaseEnabled && auth) {
      await signInWithEmailAndPassword(auth, email, password);
      const profile = await authApi.syncFirebaseUser({});
      setUser(profile);
      setAuthMode("firebase");
      return profile;
    }

    const data = await authApi.loginLocal({ email, password });
    setStoredToken(data.access_token);
    setUser(data.user);
    setAuthMode("local-dev");
    return data.user;
  };

  const loginWithGoogle = async (demoIdentity) => {
    if (isFirebaseEnabled && auth && googleProvider) {
      await signInWithPopup(auth, googleProvider);
      const profile = await authApi.syncFirebaseUser({});
      setUser(profile);
      setAuthMode("firebase");
      return profile;
    }

    const data = await authApi.googleDemoLogin(
      demoIdentity || {
        email: "alex.student@simulearn.edu",
        full_name: "Alex Rivera",
      }
    );
    setStoredToken(data.access_token);
    setUser(data.user);
    setAuthMode("local-dev");
    return data.user;
  };

  const logout = async () => {
    if (isFirebaseEnabled && auth) {
      await signOut(auth);
    }
    setStoredToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        loading,
        authMode,
        isFirebaseEnabled,
        registerWithEmail,
        loginWithEmail,
        loginWithGoogle,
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
