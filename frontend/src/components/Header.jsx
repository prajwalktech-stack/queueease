import React from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { clearAuthSession, getStoredUser } from '../api';

export default function Header({ onLogout }) {
  const navigate = useNavigate();
  const user = getStoredUser();

  function handleLogout() {
    clearAuthSession();
    if (onLogout) onLogout();
    navigate('/staff/login');
  }

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link to="/" className="brand">
          <span className="brand-mark">Q</span>
          <span>QueueEase</span>
        </Link>

        <nav className="nav-links" aria-label="Primary navigation">
          <NavLink to="/" end className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            Get Token
          </NavLink>
          <NavLink to="/display" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            Display Screen
          </NavLink>
          {user ? (
            <>
              <NavLink
                to="/staff"
                end
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                Staff Desk
              </NavLink>
              <NavLink
                to="/staff/reports"
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                Reports
              </NavLink>
              <button type="button" className="btn btn-outline btn-sm" onClick={handleLogout}>
                Sign Out
              </button>
            </>
          ) : (
            <NavLink
              to="/staff/login"
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
            >
              Staff Login
            </NavLink>
          )}
        </nav>
      </div>
    </header>
  );
}
