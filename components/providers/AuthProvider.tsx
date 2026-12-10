'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  onIdTokenChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  GoogleAuthProvider,
} from 'firebase/auth';
import { auth } from '@/lib/firebase/config';
import { webPlatformHeaders } from '@/lib/funnel/platform';
import { syncSignedInHint } from '@/lib/auth/notFoundRecovery';
import { signOutNow } from '@/lib/auth/signOutNow';

async function publishViewerCookie(token: string | null): Promise<void> {
  if (!token) {
    await fetch('/api/auth/viewer', { method: 'DELETE', cache: 'no-store' });
    return;
  }
  await fetch('/api/auth/viewer', {
    method: 'POST',
    cache: 'no-store',
    headers: webPlatformHeaders({ Authorization: `Bearer ${token}` }),
  });
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, user => {
      setUser(user);
      setLoading(false);
      syncSignedInHint(window.localStorage, Boolean(user));
      if (!user) {
        void publishViewerCookie(null).catch(() => {});
        return;
      }
      void user
        .getIdToken()
        .then(token => publishViewerCookie(token))
        .catch(() => publishViewerCookie(null).catch(() => {}));
    });

    return unsubscribe;
  }, []);

  const signInWithGoogle = async () => {
    const provider = new GoogleAuthProvider();
    await signInWithPopup(auth, provider);
  };

  const signInWithEmail = async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email, password);
  };

  const signUpWithEmail = async (email: string, password: string) => {
    await createUserWithEmailAndPassword(auth, email, password);
  };

  const resetPassword = async (email: string) => {
    await sendPasswordResetEmail(auth, email);
  };

  const handleSignOut = () =>
    signOutNow({
      clearHint: () => syncSignedInHint(window.localStorage, false),
      deleteCookie: () => publishViewerCookie(null),
      signOut: () => signOut(auth),
    });

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        resetPassword,
        signOut: handleSignOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

