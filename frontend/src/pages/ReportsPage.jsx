import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, clearAuthSession } from '../api';

export default function ReportsPage() {
  const navigate = useNavigate();
  const [services, setServices] = useState([]);
  const [days, setDays] = useState(7);
  const [serviceId, setServiceId] = useState('');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .getServices()
      .then((data) => setServices(data.services))
      .catch(() => {});
  }, []);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getReportsSummary({ days, serviceId });
      setReport(data);
    } catch (err) {
      if (err.status === 401) {
        clearAuthSession();
        navigate('/staff/login', { replace: true });
        return;
      }
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [days, serviceId, navigate]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const maxDailyTotal = Math.max(
    1,
    ...(report?.tokensPerDay || []).map((row) => row.total)
  );
  const maxHourCount = Math.max(
    1,
    ...(report?.peakHours || []).map((row) => row.count)
  );

  return (
    <div className="page-container">
      <div className="page-heading-row">
        <div>
          <h1>Queue Reports &amp; Analytics</h1>
          <p>Daily token volume, average waiting time, and peak visitor hours.</p>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <select
            aria-label="Filter by desk"
            className="form-select"
            style={{ width: 'auto', minWidth: 180 }}
            value={serviceId}
            onChange={(e) => setServiceId(e.target.value)}
          >
            <option value="">All Desks</option>
            {services.map((svc) => (
              <option key={svc.id} value={svc.id}>
                {svc.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Date range"
            className="form-select"
            style={{ width: 'auto', minWidth: 140 }}
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            <option value={7}>Last 7 Days</option>
            <option value={14}>Last 14 Days</option>
            <option value={30}>Last 30 Days</option>
            <option value={90}>Last 90 Days</option>
          </select>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loading && !report ? (
        <div className="card">
          <p className="muted-text" style={{ margin: 0 }}>
            Loading report data...
          </p>
        </div>
      ) : report ? (
        <>
          <div className="grid-4" style={{ marginBottom: 16 }}>
            <div className="card" style={{ padding: 18 }}>
              <div className="stat-value blue">{report.overview.totalTokens}</div>
              <div className="stat-caption">Total Tokens ({report.days}d)</div>
            </div>
            <div className="card" style={{ padding: 18 }}>
              <div className="stat-value teal">{report.overview.completedTokens}</div>
              <div className="stat-caption">Completed Tokens</div>
            </div>
            <div className="card" style={{ padding: 18 }}>
              <div className="stat-value">{report.overview.avgWaitMinutes} min</div>
              <div className="stat-caption">Average Wait Time</div>
            </div>
            <div className="card" style={{ padding: 18 }}>
              <div className="stat-value">
                {report.overview.busiestHour ? report.overview.busiestHour.label : '—'}
              </div>
              <div className="stat-caption">Peak Hour</div>
            </div>
          </div>

          <div className="grid-2">
            <div className="card">
              <h2 className="card-title">Tokens per Day</h2>
              {report.tokensPerDay.length === 0 ? (
                <p className="muted-text" style={{ margin: 0 }}>
                  No tokens recorded for this period.
                </p>
              ) : (
                <div className="bar-list">
                  {report.tokensPerDay.map((row) => (
                    <div key={row.date} className="bar-row">
                      <span>{row.date}</span>
                      <div className="bar-track">
                        <div
                          className="bar-fill"
                          style={{ width: `${Math.round((row.total / maxDailyTotal) * 100)}%` }}
                        />
                      </div>
                      <span className="bar-count">{row.total}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card">
              <h2 className="card-title">Peak Hours</h2>
              {report.peakHours.length === 0 ? (
                <p className="muted-text" style={{ margin: 0 }}>
                  No hourly data available for this period.
                </p>
              ) : (
                <div className="bar-list">
                  {report.peakHours.map((row) => (
                    <div key={row.hour} className="bar-row">
                      <span>{row.label}</span>
                      <div className="bar-track">
                        <div
                          className="bar-fill teal"
                          style={{ width: `${Math.round((row.count / maxHourCount) * 100)}%` }}
                        />
                      </div>
                      <span className="bar-count">{row.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="card" style={{ marginTop: 16 }}>
            <h2 className="card-title">Daily Breakdown</h2>
            {report.tokensPerDay.length === 0 ? (
              <p className="muted-text" style={{ margin: 0 }}>
                No records found.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Total Tokens</th>
                      <th>Completed</th>
                      <th>Skipped</th>
                      <th>Avg Wait (min)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.tokensPerDay.map((row) => (
                      <tr key={row.date}>
                        <td><strong>{row.date}</strong></td>
                        <td>{row.total}</td>
                        <td>{row.completed}</td>
                        <td>{row.skipped}</td>
                        <td>{row.avgWaitMinutes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
