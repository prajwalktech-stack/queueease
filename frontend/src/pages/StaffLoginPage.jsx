import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, saveAuthSession } from '../api';

export default function StaffLoginPage({ onLogin }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const data = await api.login(email.trim(), password);
      saveAuthSession(data.token, data.user);
      if (onLogin) onLogin();
      navigate('/staff', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="page-container narrow">
      <div className="page-heading">
        <h1>Staff Sign In</h1>
        <p>Authorized clinic and office staff only. Sign in to manage queues and view reports.</p>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="staff-email" className="form-label">
              Email Address
            </label>
            <input
              id="staff-email"
              type="email"
              className="form-input"
              placeholder="staff@queueease.local"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="staff-password" className="form-label">
              Password
            </label>
            <input
              id="staff-password"
              type="password"
              className="form-input"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>

          <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
            {submitting ? 'Signing In...' : 'Sign In'}
          </button>
        </form>

        <div className="alert alert-info" style={{ marginTop: 18, marginBottom: 0 }}>
          <strong>Default local demo logins</strong> (created by <code>npm run db:init</code>):
          <div style={{ marginTop: 6, fontSize: '0.86rem' }}>
            Admin: <code>admin@queueease.local</code> / <code>Admin@123</code>
            <br />
            Staff: <code>staff@queueease.local</code> / <code>Staff@123</code>
          </div>
        </div>
      </div>
    </div>
  );
}
