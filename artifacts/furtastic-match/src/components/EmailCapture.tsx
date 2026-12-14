import { useState } from 'react';
import { Mail, MailCheck } from './CustomIcons';
import Icon from './Icon';
import { trackEvent } from '../lib/analytics';

// Visitor-facing wording, per page. "results" emails the person their matches;
// "updates" (breed pages, which have no results) only joins the email list.
const COPY = {
  results: {
    heading: 'Save your results',
    sub: 'Get these matches by email so you can come back to them or forward them to family.',
    note: "We'll email you these matches and add you to the FurtasticMatch email list. Unsubscribe anytime.",
    success: 'Sent! Check your inbox (and spam folder).',
    button: 'Email me',
    skip: "No thanks, I'll just share the link",
  },
  updates: {
    heading: 'Join the FurtasticMatch email list',
    sub: 'Leave your email to join our list.',
    note: 'Unsubscribe anytime.',
    success: "Thanks, you're on the list.",
    button: 'Save',
    skip: 'No thanks',
  },
} as const;

interface EmailCaptureProps {
  mode?: keyof typeof COPY;
}

export default function EmailCapture({ mode = 'updates' }: EmailCaptureProps) {
  const copy = COPY[mode];
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState(''); // honeypot: hidden from people, bots fill it
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skipped, setSkipped] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || sending) return;
    setSending(true);
    setError(null);
    try {
      // Same-origin VPS endpoint (fm-results-email service). The server builds the
      // email from the results code; no API key is ever in the browser.
      const r = mode === 'results' ? new URLSearchParams(window.location.search).get('r') ?? '' : '';
      const res = await fetch('/api/save-results', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email, mode, r, website }),
      });
      const data = await res.json().catch(() => null);
      // Only claim success when the server says it worked (and, for results, that
      // the email actually went out).
      if (res.ok && data?.ok && (mode !== 'results' || data.emailed)) {
        setSubmitted(true);
        trackEvent('email_capture', { mode });
      } else if (res.status === 429) {
        setError('Too many tries. Please wait a few minutes and try again.');
      } else if (data?.error === 'invalid email') {
        setError("That email address doesn't look right. Please check it and try again.");
      } else {
        setError("Sorry, that didn't go through. Please try again in a minute.");
      }
    } catch {
      setError("Sorry, that didn't go through. Please try again in a minute.");
    } finally {
      setSending(false);
    }
  };

  if (skipped) return null;

  return (
    <div className="card" style={{ padding: '24px', margin: '32px 0', textAlign: 'center' }}>
      {submitted ? (
        <div data-testid="display-email-success" style={{ color: 'var(--cta-text)', fontWeight: 700, fontSize: '18px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
          <Icon icon={MailCheck} size={20} /> {copy.success}
        </div>
      ) : (
        <>
          <div style={{ marginBottom: '8px', display: 'flex', justifyContent: 'center' }}><Icon icon={Mail} size={32} color="var(--cta)" /></div>
          <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '24px', margin: '0 0 8px 0', color: 'var(--text-primary)' }}>{copy.heading}</h3>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '16px', fontSize: '15px' }}>
            {copy.sub}
          </p>
          <form onSubmit={handleSubmit} style={{ display: 'flex', gap: '8px', maxWidth: '400px', margin: '0 auto' }}>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Your email address"
              aria-label="Email address"
              data-testid="input-email-capture"
              style={{
                flex: 1,
                padding: '12px 16px',
                borderRadius: '12px',
                border: '2px solid var(--border)',
                fontFamily: 'var(--font-body)',
                fontSize: '16px',
              }}
              required
            />
            {/* Honeypot: off-screen, skipped by keyboard and screen readers. */}
            <input
              type="text"
              name="website"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              style={{ position: 'absolute', left: '-9999px', width: '1px', height: '1px', opacity: 0 }}
            />
            <button type="submit" className="btn-primary" data-testid="button-email-submit" style={{ padding: '12px 24px' }} disabled={sending}>
              {sending ? 'Sending…' : copy.button}
            </button>
          </form>
          {error && (
            <p role="alert" data-testid="display-email-error" style={{ color: '#B42318', fontSize: '14px', margin: '10px 0 0' }}>
              {error}
            </p>
          )}
          <p style={{ color: 'var(--text-muted)', fontSize: '12px', margin: '10px 0 0' }}>{copy.note}</p>
          <button
            type="button"
            onClick={() => setSkipped(true)}
            data-testid="button-email-skip"
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--text-muted)',
              fontSize: '14px',
              marginTop: '16px',
              cursor: 'pointer',
              textDecoration: 'underline',
            }}
          >
            {copy.skip}
          </button>
        </>
      )}
    </div>
  );
}