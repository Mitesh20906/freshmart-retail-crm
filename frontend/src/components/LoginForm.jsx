'use client';

import { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';

export default function LoginForm({ sessionExpired }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const emailRef = useRef(null);
  const passwordRef = useRef(null);

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorMsg('');

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setErrorMsg('Please enter your staff email address.');
      emailRef.current?.focus();
      return;
    }
    if (!password) {
      setErrorMsg('Please enter your password.');
      passwordRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/session/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'same-origin',
        body: JSON.stringify({ email: cleanEmail, password }),
      });

      const payload = await response.json();

      if (!response.ok || !payload?.success) {
        setErrorMsg(payload?.message || 'Invalid email or password.');
        return;
      }

      router.push('/dashboard');
      router.refresh();
    } catch {
      setErrorMsg('Unable to reach authentication server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="card" aria-labelledby="login-heading">
      <h1 id="login-heading" style={{ marginTop: 0, color: 'var(--green-900)' }}>
        Staff CRM Login
      </h1>
      <p className="meta-text">
        Sign in with your FreshMart Admin or Sales Staff credentials. Sessions are stored
        securely in HttpOnly cookies.
      </p>

      {sessionExpired && !errorMsg && (
        <div role="status" className="alert alert-info">
          Your session is missing or has expired. Please log in to continue.
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="alert alert-error">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate aria-labelledby="login-heading">
        <div className="form-group">
          <label htmlFor="login-email">
            Staff Email <span aria-hidden="true">*</span>
          </label>
          <input
            ref={emailRef}
            id="login-email"
            name="email"
            type="email"
            className="form-control"
            autoComplete="email"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div className="form-group">
          <label htmlFor="login-password">
            Password <span aria-hidden="true">*</span>
          </label>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <input
              ref={passwordRef}
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              className="form-control"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              aria-pressed={showPassword}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((prev) => !prev)}
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        <button type="submit" className="btn" disabled={submitting} style={{ width: '100%' }}>
          {submitting ? 'Signing In...' : 'Sign In'}
        </button>
      </form>
    </section>
  );
}
