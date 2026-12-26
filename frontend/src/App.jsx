import React, { useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Header from './components/Header';
import { getAuthToken } from './api';
import VisitorPage from './pages/VisitorPage';
import DisplayPage from './pages/DisplayPage';
import StaffLoginPage from './pages/StaffLoginPage';
import StaffDashboardPage from './pages/StaffDashboardPage';
import ReportsPage from './pages/ReportsPage';

function ProtectedRoute({ children }) {
  const token = getAuthToken();
  if (!token) {
    return <Navigate to="/staff/login" replace />;
  }
  return children;
}

export default function App() {
  const [, setAuthTick] = useState(0);

  function refreshAuthView() {
    setAuthTick((n) => n + 1);
  }

  return (
    <>
      <Header onLogout={refreshAuthView} />
      <main>
        <Routes>
          <Route path="/" element={<VisitorPage />} />
          <Route path="/display" element={<DisplayPage />} />
          <Route path="/staff/login" element={<StaffLoginPage onLogin={refreshAuthView} />} />
          <Route
            path="/staff"
            element={
              <ProtectedRoute>
                <StaffDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/staff/reports"
            element={
              <ProtectedRoute>
                <ReportsPage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  );
}
