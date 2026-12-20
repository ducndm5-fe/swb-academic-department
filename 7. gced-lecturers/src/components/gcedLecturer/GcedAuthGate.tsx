/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useState, useEffect } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { Mail, KeyRound, AlertCircle, LogIn, GraduationCap } from 'lucide-react';

export interface GcedAuthContextType {
  user: User | null;
  session: Session | null;
  isConfigured: boolean;
  signOut: () => Promise<void>;
}

const GcedAuthContext = createContext<GcedAuthContextType | null>(null);

export const useGcedAuth = (): GcedAuthContextType => {
  const ctx = useContext(GcedAuthContext);
  if (!ctx) throw new Error('useGcedAuth must be used inside GcedAuthGate');
  return ctx;
};

interface GcedAuthGateProps {
  children: React.ReactNode;
}

export const GcedAuthGate: React.FC<GcedAuthGateProps> = ({ children }) => {
  const isConfigured = isSupabaseConfigured();
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    if (!isConfigured) {
      setIsLoading(false);
      return;
    }

    let active = true;
    supabase.auth.getSession().then(({ data: { session: current } }) => {
      if (active) {
        setSession(current);
        setUser(current?.user ?? null);
        setIsLoading(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) {
        setSession(nextSession);
        setUser(nextSession?.user ?? null);
        setIsLoading(false);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [isConfigured]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const cleanEmail = email.trim();
    const cleanPassword = password.trim();

    if (!cleanEmail || !cleanPassword) {
      setAuthError('Please enter your lecturer email and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: cleanPassword,
      });

      if (error) {
        const msg = error.message.toLowerCase();
        if (msg.includes('invalid login credentials') || msg.includes('invalid credentials')) {
          setAuthError('Invalid email or password. Please check your credentials and try again.');
        } else if (msg.includes('email not confirmed')) {
          setAuthError('Your account email has not been confirmed yet. Please contact the Academic Department.');
        } else {
          setAuthError(`Sign in failed: ${error.message}`);
        }
      } else if (data?.user) {
        setUser(data.user);
        setSession(data.session);
      }
    } catch (err: any) {
      setAuthError(err?.message ? `Connection error: ${err.message}` : 'Unable to reach authentication server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    try {
      if (isConfigured) {
        await supabase.auth.signOut();
      }
    } finally {
      setUser(null);
      setSession(null);
    }
  };

  const ctxValue: GcedAuthContextType = {
    user,
    session,
    isConfigured,
    signOut: handleSignOut,
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-app-bg flex flex-col items-center justify-center p-4">
        <div className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] shadow-(--shadow-card) px-8 py-7 flex flex-col items-center text-center max-w-sm w-full">
          {logoError ? (
            <div className="w-16 h-16 rounded-[var(--radius-lg)] bg-brand-red text-white flex items-center justify-center font-bold text-lg tracking-tight mb-4">
              SWN
            </div>
          ) : (
            <img
              src="/logo-sut.png"
              alt="Swinburne Vietnam (Danang)"
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="h-20 w-auto object-contain mb-4 block"
            />
          )}
          <div className="flex items-center gap-2 text-xs font-semibold text-ink-primary">
            <span className="w-3.5 h-3.5 rounded-full border-2 border-border-hairline border-t-brand-red animate-spin" />
            <span>Checking your session…</span>
          </div>
          <p className="text-[11px] text-ink-muted mt-1.5">
            GCED Lecturers · Swinburne Vietnam (Danang)
          </p>
        </div>
      </div>
    );
  }

  if (user || !isConfigured) {
    return (
      <GcedAuthContext.Provider value={ctxValue}>
        {children}
      </GcedAuthContext.Provider>
    );
  }

  return (
    <GcedAuthContext.Provider value={ctxValue}>
      <div className="min-h-screen bg-app-bg flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
        <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
          {logoError ? (
            <div className="inline-flex w-20 h-20 rounded-[var(--radius-xl)] bg-brand-red text-white items-center justify-center font-extrabold text-2xl tracking-tight shadow-(--shadow-elevated)">
              SWN
            </div>
          ) : (
            <img
              src="/logo-sut.png"
              alt="Swinburne Vietnam (Danang)"
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="h-24 sm:h-28 w-auto object-contain mx-auto block"
            />
          )}
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-ink-primary">
            GCED Lecturers
          </h1>
          <p className="mt-1 text-xs font-medium text-ink-secondary">
            Global Citizenship Education · Swinburne Vietnam (Danang)
          </p>
        </div>

        <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
          <div className="bg-surface py-7 px-6 sm:px-8 shadow-(--shadow-elevated) rounded-[var(--radius-xl)] border border-border-hairline">
            <div className="mb-5 pb-4 border-b border-border-hairline">
              <h2 className="text-sm font-bold text-ink-primary">Sign in to your workspace</h2>
              <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                Use your lecturer account (e.g., <span className="font-mono text-ink-secondary">locnth@fpt.edu.vn</span>) and password provided by the Academic Department.
              </p>
            </div>

            {authError && (
              <div
                role="alert"
                className="mb-5 p-3.5 rounded-[var(--radius-md)] bg-status-failed-bg border border-status-failed-border text-xs text-status-failed flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="font-medium leading-relaxed">{authError}</p>
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label
                  htmlFor="lecturer-email"
                  className="block text-xs font-semibold text-ink-primary mb-1.5"
                >
                  Lecturer Email
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-ink-muted">
                    <Mail className="h-4 w-4" />
                  </div>
                  <input
                    id="lecturer-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="username@fpt.edu.vn"
                    className="block w-full pl-9 pr-3 py-2.5 text-sm border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/30 focus:border-brand-red text-ink-primary bg-surface placeholder:text-ink-muted/70 transition-colors"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="lecturer-password"
                  className="block text-xs font-semibold text-ink-primary mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-ink-muted">
                    <KeyRound className="h-4 w-4" />
                  </div>
                  <input
                    id="lecturer-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="block w-full pl-9 pr-3 py-2.5 text-sm border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/30 focus:border-brand-red text-ink-primary bg-surface placeholder:text-ink-muted/70 transition-colors"
                  />
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full flex justify-center items-center gap-2 py-2.5 px-4 border border-transparent rounded-[var(--radius-md)] shadow-(--shadow-card) text-xs font-semibold text-white bg-brand-red hover:bg-brand-red-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-brand-red disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{isSubmitting ? 'Signing in…' : 'Sign in'}</span>
                </button>
              </div>
            </form>

            <div className="mt-5 pt-4 border-t border-border-hairline flex items-start gap-2 text-[11px] text-ink-muted leading-relaxed">
              <GraduationCap className="w-3.5 h-3.5 shrink-0 mt-0.5 text-ink-muted" />
              <span>
                For EGC &amp; GCS lecturers only. Need account access or password reset? Contact{' '}
                <span className="font-medium text-ink-secondary">globalcitizen_dn@fe.edu.vn</span>.
              </span>
            </div>
          </div>

          <footer className="mt-6 text-center space-y-0.5">
            <p className="text-xs font-medium text-ink-secondary">
              Swinburne Vietnam (Danang) · Academic Department
            </p>
            <p className="text-[11px] text-ink-muted">
              Global Citizenship Education Portal
            </p>
          </footer>
        </div>
      </div>
    </GcedAuthContext.Provider>
  );
};
