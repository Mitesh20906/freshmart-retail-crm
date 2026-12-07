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
  const [feedback, setFeedback] = useState(null);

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
      nextErrors.phone = 'Please provide at least a phone number or an email address.';
      nextErrors.email = 'Please provide at least a phone number or an email address.';
    } else {
      if (phone) {
        const digits = phone.replace(/[\s\-().+]/g, '');
        if (!/^\d{10,15}$/.test(digits)) {
          nextErrors.phone = 'Please enter a valid phone number (10 to 15 digits).';
        }
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        nextErrors.email = 'Please enter a valid email address.';
      }
    }

    if (message.length < 3) {
      nextErrors.message = 'Please enter your enquiry message (at least 3 characters).';
    }

    return nextErrors;
  }

  function handleChange(field) {
    return (event) => {
      const value = event.target.value;
      setForm((prev) => ({ ...prev, [field]: value }));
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
      setFeedback({
        type: 'success',
        message:
          payload.message ||
          'Thank you! Your enquiry has been received. Our team will contact you soon.',
      });
    } catch {
      setFeedback({
        type: 'error',
        message: 'Network error while sending your enquiry. Please try again shortly.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="card" aria-labelledby="enquiry-form-heading">
      <h2 id="enquiry-form-heading">Send Us an Enquiry</h2>
      <p className="meta-text">
        Please enter your name, at least one contact method (phone or email), and how we can
        help you. No account is required.
      </p>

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

        <div className="form-group">
          <label htmlFor="enquiry-phone">Phone Number</label>
          <input
            ref={phoneRef}
            id="enquiry-phone"
            name="phone"
            type="tel"
            inputMode="tel"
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
            Provide a 10–15 digit phone number (or provide an email address below).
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
          {errors.email && (
            <span id="enquiry-email-err" className="field-error">
              {errors.email}
            </span>
          )}
        </div>

        <div className="form-group">
          <label htmlFor="enquiry-message">
            Enquiry Details <span aria-hidden="true">*</span>
          </label>
          <textarea
            ref={messageRef}
            id="enquiry-message"
            name="message"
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

        <button type="submit" className="btn" disabled={submitting}>
          {submitting ? 'Submitting Enquiry...' : 'Submit Enquiry'}
        </button>
      </form>
    </section>
  );
}
