import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { SITE } from '../config/site';

function AdminLogin() {
  const [email, setEmail] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const handlePinChange = (value: string) => {
    // Allow numbers only, maximum 6 digits
    const digitsOnly = value.replace(/\D/g, '').slice(0, 6);
    setPin(digitsOnly);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }

    if (pin.length !== 6) {
      setError('Please enter a 6-digit PIN.');
      return;
    }

    // Placeholder check for testing the form UI
    setMessage(`Ready to sign in as ${cleanEmail} (connect your backend API here).`);
  };

  return (
    <main className="legal-page">
      <div className="container" style={{ maxWidth: '420px' }}>
        <h1 style={{ textAlign: 'center' }}>Admin Login</h1>
        <p className="legal-date" style={{ textAlign: 'center' }}>
          {SITE.appName} • Admin Access Only
        </p>

        <form onSubmit={handleSubmit} className="feature-card">
          <div style={{ marginBottom: '16px' }}>
            <label
              htmlFor="admin-email"
              style={{ display: 'block', fontWeight: 600, marginBottom: '6px' }}
            >
              Email Address
            </label>
            <input
              id="admin-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@example.com"
              required
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                fontSize: '1rem',
              }}
            />
          </div>

          <div style={{ marginBottom: '16px' }}>
            <label
              htmlFor="admin-pin"
              style={{ display: 'block', fontWeight: 600, marginBottom: '6px' }}
            >
              6-Digit PIN
            </label>
            <input
              id="admin-pin"
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(e) => handlePinChange(e.target.value)}
              placeholder="••••••"
              maxLength={6}
              required
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                fontSize: '1rem',
                letterSpacing: '4px',
              }}
            />
          </div>

          {error && (
            <p style={{ color: '#c0392b', marginBottom: '12px', fontSize: '0.9rem' }}>
              {error}
            </p>
          )}

          {message && (
            <p style={{ color: 'var(--green)', marginBottom: '12px', fontSize: '0.9rem' }}>
              {message}
            </p>
          )}

          <button type="submit" className="download-btn" style={{ width: '100%' }}>
            Login
          </button>
        </form>

        <p className="legal-back" style={{ textAlign: 'center' }}>
          <Link to="/">&larr; Back to Home</Link>
        </p>
      </div>
    </main>
  );
}

export default AdminLogin;