import React, { createContext, useContext, useState, useEffect } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Mail, KeyRound, AlertCircle, LogIn, GraduationCap } from 'lucide-react';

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
  const [logoError, setLogoError] = useState<boolean>(false);

  useEffect(() => {
    if (!isConfigured) {
      setIsLoadingAuth(false);
      setIsOfflineMode(true);
      return;
    }

    let isMounted = true;

    // Get current session
    supabase.auth.getSession().then(({ data: { session: currentSession } }) => {
      if (isMounted) {
        setSession(currentSession);
        setUser(currentSession?.user ?? null);
        setIsLoadingAuth(false);
      }
    });

    // Listen for auth changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (isMounted) {
        setSession(newSession);
        setUser(newSession?.user ?? null);
        setIsLoadingAuth(false);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [isConfigured]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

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

  // Not authenticated & Supabase is configured -> Show Login Screen
  return (
    <AuthContext.Provider value={contextValue}>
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
          <h1 className="mt-4 text-xl font-bold tracking-tight text-ink-primary">
            Swinburne Vietnam (Danang)
          </h1>
          <p className="mt-1 text-xs text-ink-secondary font-medium">
            Academic Staff Portal
          </p>
          <p className="text-[11px] text-ink-muted mt-0.5">
            Academic Department
          </p>
        </div>

        <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
          <div className="bg-surface py-7 px-6 sm:px-8 shadow-(--shadow-elevated) rounded-[var(--radius-xl)] border border-border-hairline">
            {/* Error Message */}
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
                  htmlFor="staff-email"
                  className="block text-xs font-semibold text-ink-primary mb-1.5"
                >
                  Academic Officer Email
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-ink-muted">
                    <Mail className="h-4 w-4" />
                  </div>
                  <input
                    id="staff-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="email@fpt.edu.vn"
                    className="block w-full pl-9 pr-3 py-2.5 text-sm border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/30 focus:border-brand-red text-ink-primary bg-surface placeholder:text-ink-muted/70 transition-colors"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="staff-password"
                  className="block text-xs font-semibold text-ink-primary mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-ink-muted">
                    <KeyRound className="h-4 w-4" />
                  </div>
                  <input
                    id="staff-password"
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
                  <span>
                    {isSubmitting
                      ? 'Authenticating…'
                      : 'Sign in'}
                  </span>
                </button>
              </div>
            </form>

            <div className="mt-5 pt-4 border-t border-border-hairline flex items-start gap-2 text-[11px] text-ink-muted leading-relaxed">
              <GraduationCap className="w-3.5 h-3.5 shrink-0 mt-0.5 text-ink-muted" />
              <span>
                Internal access for Swinburne Vietnam (Danang) academic officer only. Please contact DucNDM5 to create account!
              </span>
            </div>
          </div>

          <footer className="mt-6 text-center space-y-0.5">
            <p className="text-xs font-medium text-ink-secondary">
              Developed by Nguyen Dang Minh Duc (FSW DN)
            </p>
            <p className="text-[11px] text-ink-muted">
              Academic and Industry Liaison Officer
            </p>
          </footer>
        </div>
      </div>
    </AuthContext.Provider>
  );
};
