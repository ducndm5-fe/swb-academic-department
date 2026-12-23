import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Mail, KeyRound, AlertCircle, LogIn, GraduationCap, Eye, EyeOff, Building2, Clock } from 'lucide-react';

const SESSION_MAX_AGE_MS = 2 * 60 * 60 * 1000; // 2 hours
const SESSION_CHECK_INTERVAL_MS = 30 * 1000; // 30s fallback check
const CLOCK_SKEW_TOLERANCE_MS = 60 * 1000; // 1 min tolerance
const LOGIN_TIMESTAMP_KEY = 'swb_academic_login_at';

function readLoginTimestamp(): number | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(LOGIN_TIMESTAMP_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function writeLoginTimestamp(timestamp: number): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LOGIN_TIMESTAMP_KEY, String(timestamp));
    }
  } catch {
    // Ignore storage quota or privacy mode errors
  }
}

function clearLoginTimestamp(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(LOGIN_TIMESTAMP_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function resolveInitialLoginTimestamp(currentSession: Session): number {
  const stored = readLoginTimestamp();
  if (stored !== null) return stored;

  const lastSignInRaw = currentSession.user?.last_sign_in_at;
  if (lastSignInRaw) {
    const parsed = Date.parse(lastSignInRaw);
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= Date.now() + CLOCK_SKEW_TOLERANCE_MS) {
      return parsed;
    }
  }

  return Date.now();
}

function isSessionExpired(loginAt: number, now: number = Date.now()): boolean {
  return loginAt > now + CLOCK_SKEW_TOLERANCE_MS || now - loginAt >= SESSION_MAX_AGE_MS;
}

export interface AuthContextType {
  user: User | null;
  session: Session | null;
  isConfigured: boolean;
  isOfflineMode: boolean;
  signOut: () => Promise<void>;
  switchToOfflineMode: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthGate provider');
  }
  return context;
};

interface AuthGateProps {
  children: React.ReactNode;
}

export const AuthGate: React.FC<AuthGateProps> = ({ children }) => {
  const isConfigured = isSupabaseConfigured();
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoadingAuth, setIsLoadingAuth] = useState<boolean>(true);
  const [isOfflineMode, setIsOfflineMode] = useState<boolean>(!isConfigured);

  // Form states
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<boolean>(false);
  const [campusImgError, setCampusImgError] = useState<boolean>(false);
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const isExpiringRef = useRef<boolean>(false);
  const loginTimestampRef = useRef<number | null>(null);

  const forceExpireSession = useCallback(async () => {
    if (isExpiringRef.current) return;
    isExpiringRef.current = true;
    loginTimestampRef.current = null;
    clearLoginTimestamp();

    try {
      if (isConfigured) {
        await supabase.auth.signOut();
      }
    } catch {
      // Ensure local session clears even if signOut request fails
    } finally {
      setSession(null);
      setUser(null);
      setIsSubmitting(false);
      setAuthError(null);
      setSessionExpiredNotice('Phiên đăng nhập đã hết hạn sau 2 giờ. Vui lòng đăng nhập lại.');
      setIsLoadingAuth(false);
      isExpiringRef.current = false;
    }
  }, [isConfigured]);

  useEffect(() => {
    if (!isConfigured) {
      setIsLoadingAuth(false);
      setIsOfflineMode(true);
      return;
    }

    let isMounted = true;

    // Get current session and enforce 2-hour maximum age
    supabase.auth.getSession().then(({ data: { session: currentSession } }) => {
      if (!isMounted) return;

      if (currentSession) {
        const loginAt = loginTimestampRef.current ?? resolveInitialLoginTimestamp(currentSession);
        if (isSessionExpired(loginAt)) {
          void forceExpireSession();
          return;
        }
        loginTimestampRef.current = loginAt;
        if (readLoginTimestamp() === null) {
          writeLoginTimestamp(loginAt);
        }
        setSession(currentSession);
        setUser(currentSession.user ?? null);
      } else {
        loginTimestampRef.current = null;
        clearLoginTimestamp();
        setSession(null);
        setUser(null);
      }

      setIsLoadingAuth(false);
    });

    // Listen for auth changes without resetting the 2-hour clock on token refresh
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (!isMounted) return;

      if (event === 'SIGNED_OUT' || !newSession) {
        loginTimestampRef.current = null;
        clearLoginTimestamp();
        setSession(null);
        setUser(null);
        setIsLoadingAuth(false);
        return;
      }

      const stored = readLoginTimestamp() ?? loginTimestampRef.current;
      const loginAt =
        stored !== null ? stored : resolveInitialLoginTimestamp(newSession);

      if (isSessionExpired(loginAt)) {
        void forceExpireSession();
        return;
      }

      loginTimestampRef.current = loginAt;
      if (readLoginTimestamp() === null) {
        writeLoginTimestamp(loginAt);
      }

      setSession(newSession);
      setUser(newSession.user ?? null);
      setIsLoadingAuth(false);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [isConfigured, forceExpireSession]);

  // Enforce automatic logout at exactly 2 hours (survives sleep/tab throttling & syncs across tabs)
  useEffect(() => {
    if (!isConfigured || isOfflineMode || !user || !session) return;

    const initialLoginAt =
      readLoginTimestamp() ??
      loginTimestampRef.current ??
      resolveInitialLoginTimestamp(session);
    loginTimestampRef.current = initialLoginAt;
    if (readLoginTimestamp() === null) {
      writeLoginTimestamp(initialLoginAt);
    }

    const checkExpiration = (forceFromStorageEvent: boolean = false) => {
      const storedLoginAt = readLoginTimestamp();
      if (forceFromStorageEvent && storedLoginAt === null) {
        void forceExpireSession();
        return;
      }
      const effectiveLoginAt = storedLoginAt ?? loginTimestampRef.current;
      if (effectiveLoginAt === null || isSessionExpired(effectiveLoginAt)) {
        void forceExpireSession();
      }
    };

    if (isSessionExpired(initialLoginAt)) {
      void forceExpireSession();
      return;
    }

    const remainingMs = Math.max(0, SESSION_MAX_AGE_MS - (Date.now() - initialLoginAt));
    const timeoutId = window.setTimeout(() => checkExpiration(false), remainingMs);
    const intervalId = window.setInterval(() => checkExpiration(false), SESSION_CHECK_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkExpiration(false);
      }
    };

    const handleFocus = () => checkExpiration(false);

    const handleStorage = (event: StorageEvent) => {
      if (event.key === LOGIN_TIMESTAMP_KEY) {
        checkExpiration(true);
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('storage', handleStorage);

    return () => {
      window.clearTimeout(timeoutId);
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('storage', handleStorage);
    };
  }, [isConfigured, isOfflineMode, user, session, forceExpireSession]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSessionExpiredNotice(null);

    const cleanEmail = email.trim();
    const cleanPassword = password.trim();

    if (!cleanEmail || !cleanPassword) {
      setAuthError('Enter email and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: cleanPassword,
      });

      if (error) {
        if (
          error.message.toLowerCase().includes('invalid login credentials') ||
          error.message.toLowerCase().includes('invalid credentials')
        ) {
          setAuthError('Invalid email or password.');
        } else if (error.message.toLowerCase().includes('email not confirmed')) {
          setAuthError('Email not confirmed.');
        } else {
          setAuthError(`Login failed: ${error.message}`);
        }
      } else if (data?.user) {
        const now = Date.now();
        loginTimestampRef.current = now;
        writeLoginTimestamp(now);
        setUser(data.user);
        setSession(data.session);
        setIsOfflineMode(false);
      }
    } catch (err: any) {
      setAuthError(
        err.message
          ? `Auth connection error: ${err.message}`
          : 'Auth connection error.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    loginTimestampRef.current = null;
    clearLoginTimestamp();
    setSessionExpiredNotice(null);
    try {
      if (isConfigured) {
        await supabase.auth.signOut();
      }
      setUser(null);
      setSession(null);
    } catch {
      setUser(null);
      setSession(null);
    }
  };

  // Provide auth context
  const contextValue: AuthContextType = {
    user,
    session,
    isConfigured,
    isOfflineMode,
    signOut: handleSignOut,
    switchToOfflineMode: () => {},
  };

  // Initial session loading state
  if (isLoadingAuth) {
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
            <span>Đang kiểm tra phiên đăng nhập… / Checking session…</span>
          </div>
          <p className="text-[11px] text-ink-muted mt-1.5">
            Swinburne Vietnam (Danang) · Academic Department
          </p>
        </div>
      </div>
    );
  }

  // If user is authenticated OR Supabase is not configured (offline fallback), render the app
  if (user || isOfflineMode) {
    return (
      <AuthContext.Provider value={contextValue}>
        {children}
      </AuthContext.Provider>
    );
  }

  // Not authenticated & Supabase is configured -> Show Split-Screen Login Screen
  return (
    <AuthContext.Provider value={contextValue}>
      <div className="min-h-screen bg-app-bg flex items-center justify-center p-4 sm:p-6 lg:p-10">
        <div className="animate-scaleUp w-full max-w-[1360px] bg-surface rounded-[var(--radius-xl)] border border-border-hairline shadow-(--shadow-overlay) overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
          {/* Left Panel: Swinburne Vietnam (Danang) Campus Illustration */}
          <div className="relative bg-surface-subtle lg:col-span-7 h-56 sm:h-72 lg:h-auto lg:min-h-[760px] overflow-hidden border-b lg:border-b-0 lg:border-r border-border-hairline">
            {campusImgError ? (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-brand-red-light via-surface to-surface-subtle">
                <div className="w-14 h-14 rounded-[var(--radius-lg)] bg-brand-red text-white flex items-center justify-center mb-4">
                  <Building2 className="w-7 h-7" strokeWidth={1.75} />
                </div>
                <p className="text-lg font-bold tracking-tight text-brand-navy">
                  Swinburne Vietnam
                </p>
                <p className="mt-1 text-sm text-ink-secondary">
                  Danang Campus · Academic Department
                </p>
              </div>
            ) : (
              <img
                src="/swb-dn.jpg"
                alt="Watercolor illustration of Swinburne Vietnam Danang campus building"
                referrerPolicy="no-referrer"
                onError={() => setCampusImgError(true)}
                className="w-full h-full object-cover object-[center_45%] block"
              />
            )}
          </div>

          {/* Right Panel: Login Form */}
          <div className="lg:col-span-5 flex flex-col justify-between bg-surface px-6 py-8 sm:px-10 sm:py-10 lg:px-12 lg:py-12">
            <div className="flex-1 flex flex-col justify-center max-w-[400px] w-full mx-auto">
              {/* Brand Header */}
              <div className="mb-8">
                {logoError ? (
                  <div className="inline-flex w-16 h-16 rounded-[var(--radius-lg)] bg-brand-red text-white items-center justify-center font-bold text-xl tracking-tight mb-5">
                    SWN
                  </div>
                ) : (
                  <img
                    src="/logo-sut.png"
                    alt="Swinburne Vietnam (Danang)"
                    referrerPolicy="no-referrer"
                    onError={() => setLogoError(true)}
                    className="h-16 sm:h-20 w-auto object-contain block mb-5"
                  />
                )}
                <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-brand-navy leading-tight [text-wrap:balance]">
                  Academic Staff Portal
                </h1>
                <p className="mt-2 text-sm text-ink-secondary">
                  Swinburne Vietnam (Danang) <span aria-hidden="true">·</span> Academic Department
                </p>
              </div>

              {/* Session Expired Notice */}
              {sessionExpiredNotice && !authError && (
                <div
                  role="status"
                  className="mb-5 p-3.5 rounded-[var(--radius-md)] bg-status-warning-bg border border-status-warning-border text-sm text-status-warning flex items-start gap-2.5"
                >
                  <Clock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="font-medium leading-relaxed">{sessionExpiredNotice}</p>
                </div>
              )}

              {/* Error Message */}
              {authError && (
                <div
                  role="alert"
                  className="mb-5 p-3.5 rounded-[var(--radius-md)] bg-status-failed-bg border border-status-failed-border text-sm text-status-failed flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <p className="font-medium leading-relaxed">{authError}</p>
                </div>
              )}

              {/* Sign-in Form */}
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label
                    htmlFor="staff-email"
                    className="block text-sm font-medium text-ink-primary mb-1.5"
                  >
                    Academic Officer Email
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-ink-muted">
                      <Mail className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <input
                      id="staff-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="email@fpt.edu.vn"
                      className="block w-full min-h-11 pl-10 pr-3.5 py-2.5 text-sm border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red text-ink-primary bg-surface placeholder:text-ink-muted/70 transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="staff-password"
                    className="block text-sm font-medium text-ink-primary mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-ink-muted">
                      <KeyRound className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <input
                      id="staff-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="block w-full min-h-11 pl-10 pr-11 py-2.5 text-sm border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red text-ink-primary bg-surface placeholder:text-ink-muted/70 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-ink-muted hover:text-ink-primary focus-visible:outline-none focus-visible:text-brand-red transition-colors"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full min-h-11 flex justify-center items-center gap-2 py-2.5 px-5 rounded-[var(--radius-md)] text-sm font-semibold text-white bg-brand-red hover:bg-brand-red-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red disabled:opacity-50 active:scale-99 transition-[background-color,transform] duration-150 ease-out"
                  >
                    <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="whitespace-nowrap">
                      {isSubmitting ? 'Authenticating…' : 'Sign in'}
                    </span>
                  </button>
                </div>
              </form>

              <div className="mt-6 pt-5 border-t border-border-hairline flex items-start gap-2.5 text-xs text-ink-muted leading-relaxed">
                <GraduationCap className="w-4 h-4 shrink-0 mt-0.5 text-ink-muted" aria-hidden="true" />
                <span>
                  Internal access for Swinburne Vietnam (Danang) academic officer only. Please contact DucNDM5 to create account!
                </span>
              </div>
            </div>

            {/* Quiet Developer Credit */}
            <footer className="mt-8 pt-4 border-t border-border-hairline/70 max-w-[400px] w-full mx-auto text-center sm:text-left">
              <p className="text-xs font-medium text-ink-secondary">
                Developed by Nguyen Dang Minh Duc (FSW DN)
              </p>
              <p className="text-xs text-ink-muted mt-0.5">
                Academic and Industry Liaison Officer
              </p>
            </footer>
          </div>
        </div>
      </div>
    </AuthContext.Provider>
  );
};
