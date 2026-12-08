'use client';

import { useState, useRef } from 'react';
import Link from 'next/link';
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
    if (submitting) return;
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

      window.location.assign('/dashboard');
    } catch {
      setErrorMsg('Unable to reach the sign-in service. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="card" aria-labelledby="login-heading" style={{ padding: '1.75rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.9rem' }}>
        <span className="brand-mark" aria-hidden="true">
          FM
        </span>
        <div>
          <h1 id="login-heading" style={{ margin: 0, fontSize: '1.35rem', color: 'var(--green-900)' }}>
            FreshMart Staff CRM
          </h1>
          <p className="meta-text" style={{ margin: 0, fontSize: '0.85rem' }}>
            Authorized Store &amp; Sales Team Sign-In
          </p>
        </div>
      </div>

      <p className="meta-text" style={{ marginTop: 0, marginBottom: '1.15rem' }}>
        Sign in with your staff email and password to manage customer leads and follow-ups.
      </p>

      {sessionExpired && !errorMsg && (
        <div role="status" className="alert alert-info">
          Please sign in to access the FreshMart CRM dashboard.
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
            placeholder="e.g., staff@freshmart.local"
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
          <div className="password-row">
            <input
              ref={passwordRef}
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              placeholder="Enter your password"
              className="form-control"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ minBlockSize: '44px', flexShrink: 0 }}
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

      <div
        style={{
          marginTop: '1.15rem',
          paddingTop: '0.9rem',
          borderTop: '1px solid var(--border-soft)',
          textAlign: 'center',
          fontSize: '0.88rem',
        }}
      >
        Looking to send a product enquiry? <Link href="/enquiry">Submit a Customer Enquiry</Link>
      </div>
    </section>
  );
}
