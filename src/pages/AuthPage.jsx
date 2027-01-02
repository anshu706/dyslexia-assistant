import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import './auth.css';

export function hydrateLocalProgress(progress) {
  if (!progress || typeof progress !== 'object') return;
  try {
    if (progress.profile) {
      window.localStorage.setItem('da_cognitive_profile_v1', JSON.stringify(progress.profile));
    }
    if (progress.settings) {
      window.localStorage.setItem('da_settings', JSON.stringify(progress.settings));
    }
    if (progress.stats) {
      window.localStorage.setItem('da_stats', JSON.stringify(progress.stats));
    }
    if (Array.isArray(progress.flashcards)) {
      window.localStorage.setItem('da_flashcards', JSON.stringify(progress.flashcards));
    }
    if (Array.isArray(progress.documents)) {
      window.localStorage.setItem('da_documents', JSON.stringify(progress.documents));
    }
    if (progress.quizCompleted) {
      window.localStorage.setItem('da_quiz_completed', 'true');
      window.localStorage.removeItem('da_quiz_skipped');
    } else {
      window.localStorage.removeItem('da_quiz_completed');
    }
  } catch {
    /* ignore storage errors */
  }
}

export default function AuthPage({ defaultMode = 'login' }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState(
    location.pathname === '/signup' ? 'signup' : defaultMode
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [googleConfig, setGoogleConfig] = useState({
    googleClientId: '',
    googleConfigured: false,
    loaded: false,
  });

  const googleBtnContainerRef = useRef(null);

  useEffect(() => {
    setMode(location.pathname === '/signup' ? 'signup' : 'login');
    setError('');
    setInfo('');
  }, [location.pathname]);

  const getSafeRedirect = (isNewUser, progress) => {
    if (isNewUser || !progress?.quizCompleted) {
      return '/app?quiz=1';
    }
    const params = new URLSearchParams(location.search);
    const next = params.get('next') || '';
    if (next.startsWith('/app') && !next.startsWith('//')) {
      return next;
    }
    return '/app';
  };

  // If already signed in, go straight to workspace (or quiz if incomplete)
  useEffect(() => {
    let active = true;
    fetch('/api/auth/me', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.user) return;
        hydrateLocalProgress(data.progress);
        const needsQuiz = !data.progress?.quizCompleted;
        navigate(needsQuiz ? '/app?quiz=1' : '/app', { replace: true });
      })
      .catch(() => {});

    fetch('/api/auth/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        if (!active || !cfg) return;
        setGoogleConfig({
          googleClientId: cfg.googleClientId || '',
          googleConfigured: Boolean(cfg.googleConfigured),
          loaded: true,
        });
      })
      .catch(() => {
        if (active) setGoogleConfig((prev) => ({ ...prev, loaded: true }));
      });

    return () => {
      active = false;
    };
  }, [navigate]);

  // Load real Google Identity Services button when GOOGLE_CLIENT_ID is configured
  useEffect(() => {
    if (!googleConfig.googleConfigured || !googleConfig.googleClientId) return;
    let cancelled = false;

    const handleCredentialResponse = async (response) => {
      if (!response?.credential) return;
      setLoading(true);
      setError('');
      try {
        const res = await fetch('/api/auth/google', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ credential: response.credential }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Google sign-in failed.');
        }
        hydrateLocalProgress(data.progress);
        navigate(getSafeRedirect(data.isNewUser, data.progress), { replace: true });
      } catch (err) {
        setError(err.message || 'Unable to verify Google account.');
      } finally {
        setLoading(false);
      }
    };

    const renderButton = () => {
      if (cancelled || !window.google?.accounts?.id || !googleBtnContainerRef.current) return;
      window.google.accounts.id.initialize({
        client_id: googleConfig.googleClientId,
        callback: handleCredentialResponse,
      });
      googleBtnContainerRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleBtnContainerRef.current, {
        theme: 'outline',
        size: 'large',
        width: 380,
        text: mode === 'signup' ? 'signup_with' : 'signin_with',
        shape: 'rectangular',
      });
    };

    if (window.google?.accounts?.id) {
      renderButton();
      return () => {
        cancelled = true;
      };
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = renderButton;
    document.head.appendChild(script);

    return () => {
      cancelled = true;
    };
  }, [googleConfig.googleConfigured, googleConfig.googleClientId, mode, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const endpoint = mode === 'signup' ? '/api/auth/signup' : '/api/auth/login';
      const payload =
        mode === 'signup' ? { name, email, password } : { email, password };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Authentication failed.');
      }
      hydrateLocalProgress(data.progress);
      navigate(getSafeRedirect(data.isNewUser, data.progress), { replace: true });
    } catch (err) {
      setError(err.message || 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleUnconfiguredClick = () => {
    setError('');
    setInfo(
      'To enable live Google Sign-In verification, add your Google OAuth 2.0 Web Client ID as GOOGLE_CLIENT_ID and VITE_GOOGLE_CLIENT_ID in .env and restart the dev server.'
    );
  };

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError('');
    setInfo('');
    navigate(nextMode === 'signup' ? '/signup' : '/login', { replace: true });
  };

  return (
    <main className="auth-page">
      <Link to="/" className="auth-brand-link">
        <svg viewBox="0 0 37 37" width="28" height="28" fill="none" aria-hidden="true">
          <rect width="37" height="37" rx="6" fill="#EC633D" />
          <path
            d="M28 28C28 18.0589 19.9411 10 10 10"
            stroke="white"
            strokeOpacity="0.85"
            strokeWidth="2"
            strokeDasharray="2 2"
          />
        </svg>
        <span>Dyslexia Assistant</span>
      </Link>

      <section className="auth-card" aria-labelledby="auth-heading">
        <div className="auth-tabs" role="tablist" aria-label="Account access">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`auth-tab${mode === 'login' ? ' active' : ''}`}
            onClick={() => switchMode('login')}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            className={`auth-tab${mode === 'signup' ? ' active' : ''}`}
            onClick={() => switchMode('signup')}
          >
            Create Account
          </button>
        </div>

        <div className="auth-body">
          <h1 id="auth-heading" className="auth-title">
            {mode === 'signup' ? 'Create Your Reading Space' : 'Welcome Back'}
          </h1>
          <p className="auth-subtitle">
            {mode === 'signup'
              ? 'Save your personalization quiz, reading tints, documents, and progress across every session.'
              : 'Sign in to restore your saved settings, quiz results, flashcards, and progress.'}
          </p>

          {error && (
            <div className="auth-alert" role="alert">
              {error}
            </div>
          )}
          {info && (
            <div className="auth-alert info" role="status">
              {info}
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {mode === 'signup' && (
              <div className="auth-field">
                <label htmlFor="auth-name" className="auth-label">
                  Full Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  className="auth-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                  autoComplete="name"
                />
              </div>
            )}

            <div className="auth-field">
              <label htmlFor="auth-email" className="auth-label">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                className="auth-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
              />
            </div>

            <div className="auth-field">
              <label htmlFor="auth-password" className="auth-label">
                Password
              </label>
              <div className="auth-input-wrap">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  className="auth-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  style={{ paddingRight: '68px' }}
                  required
                />
                <button
                  type="button"
                  className="auth-pw-toggle"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <button type="submit" className="auth-submit" disabled={loading}>
              {loading
                ? 'Please wait…'
                : mode === 'signup'
                  ? 'Create Account & Take Quiz'
                  : 'Sign In to Workspace'}
            </button>
          </form>

          <div className="auth-divider">or verify with Google</div>

          <div className="auth-google-slot">
            {googleConfig.googleConfigured ? (
              <div ref={googleBtnContainerRef} />
            ) : (
              <button
                type="button"
                className="auth-google-btn"
                onClick={handleGoogleUnconfiguredClick}
              >
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.1-1.6H12z"
                  />
                </svg>
                <span>{mode === 'signup' ? 'Sign up with Google' : 'Sign in with Google'}</span>
              </button>
            )}
          </div>

          <p className="auth-footer-note">
            {mode === 'signup' ? (
              <>
                Already have an account?{' '}
                <button type="button" onClick={() => switchMode('login')}>
                  Sign in
                </button>
              </>
            ) : (
              <>
                New here?{' '}
                <button type="button" onClick={() => switchMode('signup')}>
                  Create an account
                </button>
              </>
            )}
          </p>
        </div>
      </section>

      <Link to="/" className="auth-back-link">
        ← Back to Home
      </Link>
    </main>
  );
}
