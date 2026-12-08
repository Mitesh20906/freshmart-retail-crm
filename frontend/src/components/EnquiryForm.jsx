'use client';

import { useState, useRef } from 'react';

export default function EnquiryForm({ apiUrl }) {
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    message: '',
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const inFlightRef = useRef(false);
  const nameRef = useRef(null);
  const phoneRef = useRef(null);
  const emailRef = useRef(null);
  const messageRef = useRef(null);

  function validateValues(values) {
    const nextErrors = {};
    const name = values.fullName.trim();
    const phone = values.phone.trim();
    const email = values.email.trim();
    const message = values.message.trim();

    if (name.length < 2) {
      nextErrors.fullName = 'Please enter your full name (at least 2 characters).';
    }

    if (!phone && !email) {
      nextErrors.phone = 'Please provide a phone number or an email address.';
      nextErrors.email = 'Please provide a phone number or an email address.';
    } else {
      if (phone) {
        const digits = phone.replace(/[\s\-().+]/g, '');
        if (!/^\d{10,15}$/.test(digits)) {
          nextErrors.phone = 'Please enter a valid 10 to 15 digit phone number.';
        }
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        nextErrors.email = 'Please enter a valid email address (e.g., name@example.com).';
      }
    }

    if (message.length < 3) {
      nextErrors.message = 'Please describe how we can help (at least 3 characters).';
    }

    return nextErrors;
  }

  function handleChange(field) {
    return (event) => {
      const value = event.target.value;
      setForm((prev) => ({ ...prev, [field]: value }));
      if (submittedSuccess) {
        setSubmittedSuccess(false);
      }
      if (errors[field] || ((field === 'phone' || field === 'email') && (errors.phone || errors.email))) {
        setErrors((prev) => {
          const copy = { ...prev };
          delete copy[field];
          if (field === 'phone' || field === 'email') {
            delete copy.phone;
            delete copy.email;
          }
          return copy;
        });
      }
    };
  }

  function handleBlur(field) {
    return () => {
      if (!form[field] && field !== 'phone' && field !== 'email') return;
      if ((field === 'phone' || field === 'email') && !form.phone && !form.email) return;
      const nextErrors = validateValues(form);
      if (nextErrors[field]) {
        setErrors((prev) => ({ ...prev, [field]: nextErrors[field] }));
      }
    };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (inFlightRef.current || submitting) return;

    setFeedback(null);

    const validationErrors = validateValues(form);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      if (validationErrors.fullName) nameRef.current?.focus();
      else if (validationErrors.phone) phoneRef.current?.focus();
      else if (validationErrors.email) emailRef.current?.focus();
      else if (validationErrors.message) messageRef.current?.focus();
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);
    try {
      const response = await fetch(`${apiUrl}/api/public/enquiries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fullName: form.fullName.trim(),
          phone: form.phone.trim() || null,
          email: form.email.trim() || null,
          message: form.message.trim(),
        }),
      });

      const payload = await response.json();

      if (!response.ok || !payload?.success) {
        if (Array.isArray(payload?.errors)) {
          const serverFieldErrors = {};
          for (const item of payload.errors) {
            if (item.field && !serverFieldErrors[item.field]) {
              serverFieldErrors[item.field] = item.message;
            }
          }
          setErrors(serverFieldErrors);
        }
        setFeedback({
          type: 'error',
          message:
            payload?.message ||
            'Unable to submit your enquiry right now. Please check your details and try again.',
        });
        return;
      }

      setErrors({});
      setForm({ fullName: '', phone: '', email: '', message: '' });
      setSubmittedSuccess(true);
      setFeedback({
        type: 'success',
        message:
          payload.message ||
          'Thank you! Your enquiry has been received. A FreshMart coordinator will contact you soon.',
      });
    } catch {
      setFeedback({
        type: 'error',
        message: 'Network error while sending your enquiry. Please try again shortly.',
      });
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <section className="card" aria-labelledby="enquiry-form-heading" style={{ marginTop: '0.75rem' }}>
      <h2 id="enquiry-form-heading" style={{ marginBottom: '0.35rem' }}>
        Send Us an Enquiry
      </h2>
      <div className="alert alert-info" style={{ marginBottom: '1rem', padding: '0.65rem 0.9rem' }}>
        <strong>Contact requirement:</strong> Enter at least your <strong>Phone Number</strong>{' '}
        or <strong>Email Address</strong> (you can provide both for faster follow-up).
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`alert ${feedback.type === 'success' ? 'alert-success' : 'alert-error'}`}
        >
          {feedback.message}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate aria-labelledby="enquiry-form-heading">
        <div className="form-group">
          <label htmlFor="enquiry-fullName">
            Full Name <span aria-hidden="true">*</span>
          </label>
          <input
            ref={nameRef}
            id="enquiry-fullName"
            name="fullName"
            type="text"
            placeholder="e.g., Priya Sharma"
            className="form-control"
            autoComplete="name"
            required
            value={form.fullName}
            onChange={handleChange('fullName')}
            onBlur={handleBlur('fullName')}
            aria-invalid={Boolean(errors.fullName)}
            aria-describedby={errors.fullName ? 'enquiry-fullName-err' : undefined}
          />
          {errors.fullName && (
            <span id="enquiry-fullName-err" className="field-error">
              {errors.fullName}
            </span>
          )}
        </div>

        <div className="form-row-2">
          <div className="form-group">
            <label htmlFor="enquiry-phone">Phone Number</label>
            <input
              ref={phoneRef}
              id="enquiry-phone"
              name="phone"
              type="tel"
              inputMode="tel"
              placeholder="e.g., 9876543210"
              className="form-control"
              autoComplete="tel"
              value={form.phone}
              onChange={handleChange('phone')}
              onBlur={handleBlur('phone')}
              aria-invalid={Boolean(errors.phone)}
              aria-describedby={
                errors.phone ? 'enquiry-phone-hint enquiry-phone-err' : 'enquiry-phone-hint'
              }
            />
            <span id="enquiry-phone-hint" className="form-hint">
              10–15 digits (optional if email provided)
            </span>
            {errors.phone && (
              <span id="enquiry-phone-err" className="field-error">
                {errors.phone}
              </span>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="enquiry-email">Email Address</label>
            <input
              ref={emailRef}
              id="enquiry-email"
              name="email"
              type="email"
              placeholder="e.g., priya@example.com"
              className="form-control"
              autoComplete="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={form.email}
              onChange={handleChange('email')}
              onBlur={handleBlur('email')}
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'enquiry-email-err' : undefined}
            />
            <span className="form-hint">Optional if phone number is entered</span>
            {errors.email && (
              <span id="enquiry-email-err" className="field-error">
                {errors.email}
              </span>
            )}
          </div>
        </div>

        <div className="form-group">
          <label htmlFor="enquiry-message">
            Enquiry Details <span aria-hidden="true">*</span>
          </label>
          <textarea
            ref={messageRef}
            id="enquiry-message"
            name="message"
            placeholder="Tell us what products, quantities, or delivery schedule you need..."
            className="form-control"
            required
            value={form.message}
            onChange={handleChange('message')}
            onBlur={handleBlur('message')}
            aria-invalid={Boolean(errors.message)}
            aria-describedby={errors.message ? 'enquiry-message-err' : undefined}
          />
          {errors.message && (
            <span id="enquiry-message-err" className="field-error">
              {errors.message}
            </span>
          )}
        </div>

        <div className="filter-actions">
          <button
            type="submit"
            className="btn"
            disabled={submitting || submittedSuccess}
            style={{ flex: '1 1 200px' }}
          >
            {submitting
              ? 'Submitting Enquiry...'
              : submittedSuccess
                ? 'Enquiry Submitted'
                : 'Submit Enquiry'}
          </button>

          {submittedSuccess && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setSubmittedSuccess(false);
                setFeedback(null);
                nameRef.current?.focus();
              }}
            >
              Send Another Enquiry
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
