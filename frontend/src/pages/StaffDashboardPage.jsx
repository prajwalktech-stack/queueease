import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import { api, clearAuthSession, getStoredUser } from '../api';
import { getSocket } from '../socket';
import StatusBadge from '../components/StatusBadge';

function formatTime(isoString) {
  if (!isoString) return '—';
  return new Date(isoString).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function StaffDashboardPage() {
  const navigate = useNavigate();
  const user = getStoredUser();
  const [services, setServices] = useState([]);
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [queueState, setQueueState] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const handleAuthError = useCallback(
    (err) => {
      if (err.status === 401) {
        clearAuthSession();
        navigate('/staff/login', { replace: true });
        return true;
      }
      return false;
    },
    [navigate]
  );

  useEffect(() => {
    let active = true;
    async function loadServices() {
      try {
        const data = await api.getServices();
        if (!active) return;
        setServices(data.services);
        const preferred =
          data.services.find((s) => s.id === user?.serviceId) || data.services[0];
        if (preferred) {
          setSelectedServiceId(String(preferred.id));
        }
      } catch (err) {
        if (active) setError(err.message);
      }
    }
    loadServices();
    return () => {
      active = false;
    };
  }, [user?.serviceId]);

  const loadQueue = useCallback(
    async (serviceId) => {
      if (!serviceId) return;
      try {
        const data = await api.getStaffQueue(serviceId);
        setQueueState(data);
        setError('');
      } catch (err) {
        if (!handleAuthError(err)) {
          setError(err.message);
        }
      }
    },
    [handleAuthError]
  );

  // Load queue & generate printable QR code whenever the selected desk changes.
  useEffect(() => {
    if (!selectedServiceId) return;
    loadQueue(selectedServiceId);

    const joinUrl = `${window.location.origin}/?service=${selectedServiceId}`;
    QRCode.toDataURL(joinUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#0B2545', light: '#FFFFFF' }
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [selectedServiceId, loadQueue]);

  // Real-time queue updates via Socket.IO.
  useEffect(() => {
    if (!selectedServiceId) return undefined;
    const socket = getSocket();

    function onConnect() {
      socket.emit('join:service', Number(selectedServiceId));
      loadQueue(selectedServiceId);
    }

    function onQueueUpdated(event) {
      if (Number(event.serviceId) === Number(selectedServiceId)) {
        loadQueue(selectedServiceId);
      }
    }

    if (socket.connected) onConnect();
    socket.on('connect', onConnect);
    socket.on('queue:updated', onQueueUpdated);

    return () => {
      socket.emit('leave:service', Number(selectedServiceId));
      socket.off('connect', onConnect);
      socket.off('queue:updated', onQueueUpdated);
    };
  }, [selectedServiceId, loadQueue]);

  async function runAction(actionFn, successLabel) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const data = await actionFn();
      setQueueState(data);
      if (data.message) {
        setMessage(data.message);
      } else if (successLabel) {
        setMessage(successLabel);
      }
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(err.message);
      }
    } finally {
      setBusy(false);
    }
  }

  const joinUrl = selectedServiceId ? `${window.location.origin}/?service=${selectedServiceId}` : '';

  return (
    <div className="page-container">
      <div className="page-heading-row">
        <div>
          <h1>Staff Queue Desk</h1>
          <p>
            Signed in as <strong>{user?.fullName || user?.email}</strong> ({user?.role})
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <label htmlFor="desk-select" className="form-label" style={{ margin: 0 }}>
            Desk:
          </label>
          <select
            id="desk-select"
            className="form-select"
            style={{ width: 'auto', minWidth: 200 }}
            value={selectedServiceId}
            onChange={(e) => setSelectedServiceId(e.target.value)}
          >
            {services.map((svc) => (
              <option key={svc.id} value={svc.id}>
                {svc.name} ({svc.code})
              </option>
            ))}
          </select>
          <Link to={`/display?service=${selectedServiceId}`} className="btn btn-outline btn-sm">
            Open Display
          </Link>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {message && <div className="alert alert-info">{message}</div>}

      <div className="grid-3" style={{ marginBottom: 16 }}>
        <div className="card" style={{ padding: 16 }}>
          <div className="stat-value blue">{queueState?.stats.waitingCount ?? 0}</div>
          <div className="stat-caption">Waiting in Queue</div>
        </div>
        <div className="card" style={{ padding: 16 }}>
          <div className="stat-value teal">{queueState?.stats.completedCount ?? 0}</div>
          <div className="stat-caption">Completed Today</div>
        </div>
        <div className="card" style={{ padding: 16 }}>
          <div className="stat-value">{queueState?.stats.skippedCount ?? 0}</div>
          <div className="stat-caption">Skipped Today</div>
        </div>
      </div>

      <div className="staff-layout">
        <div>
          {/* Currently Serving Card */}
          <div className="card serving-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <div className="ticket-label">Currently Serving</div>
                <div className="serving-code-lg">
                  {queueState?.serving ? queueState.serving.displayCode : 'None'}
                </div>
                {queueState?.serving ? (
                  <div className="muted-text" style={{ marginTop: 4 }}>
                    {queueState.serving.visitorName} &middot; Called at{' '}
                    {formatTime(queueState.serving.calledAt)}
                    {queueState.serving.recallCount > 0
                      ? ` · Recalled ${queueState.serving.recallCount}×`
                      : ''}
                  </div>
                ) : (
                  <div className="muted-text" style={{ marginTop: 4 }}>
                    Click &ldquo;Call Next&rdquo; to serve the next waiting visitor.
                  </div>
                )}
              </div>

              <div className="btn-group">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy || !selectedServiceId}
                  onClick={() =>
                    runAction(
                      () => api.callNext(Number(selectedServiceId)),
                      'Called next visitor.'
                    )
                  }
                >
                  Call Next
                </button>
                {queueState?.serving && (
                  <>
                    <button
                      type="button"
                      className="btn btn-outline"
                      disabled={busy}
                      onClick={() =>
                        runAction(
                          () => api.recallToken(queueState.serving.id),
                          `Recalled ${queueState.serving.displayCode}.`
                        )
                      }
                    >
                      Recall
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      disabled={busy}
                      onClick={() =>
                        runAction(
                          () => api.skipToken(queueState.serving.id),
                          `Skipped ${queueState.serving.displayCode}.`
                        )
                      }
                    >
                      Skip
                    </button>
                    <button
                      type="button"
                      className="btn btn-teal"
                      disabled={busy}
                      onClick={() =>
                        runAction(
                          () => api.completeToken(queueState.serving.id),
                          `Closed ${queueState.serving.displayCode}.`
                        )
                      }
                    >
                      Close Token
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Waiting Queue Table */}
          <div className="card">
            <h2 className="card-title">Waiting List</h2>
            {!queueState || queueState.waiting.length === 0 ? (
              <p className="muted-text" style={{ margin: 0 }}>
                No visitors are currently waiting for this desk.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Token</th>
                      <th>Visitor Name</th>
                      <th>Issued At</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {queueState.waiting.map((tok) => (
                      <tr key={tok.id}>
                        <td><strong>{tok.displayCode}</strong></td>
                        <td>{tok.visitorName}</td>
                        <td>{formatTime(tok.createdAt)}</td>
                        <td><StatusBadge status={tok.status} /></td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            disabled={busy}
                            onClick={() =>
                              runAction(() => api.skipToken(tok.id), `Skipped ${tok.displayCode}.`)
                            }
                          >
                            Skip
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Skipped Tokens Table */}
          <div className="card">
            <h2 className="card-title">Skipped Tokens</h2>
            {!queueState || queueState.skipped.length === 0 ? (
              <p className="muted-text" style={{ margin: 0 }}>
                No skipped tokens right now.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Token</th>
                      <th>Visitor Name</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {queueState.skipped.map((tok) => (
                      <tr key={tok.id}>
                        <td><strong>{tok.displayCode}</strong></td>
                        <td>{tok.visitorName}</td>
                        <td><StatusBadge status={tok.status} /></td>
                        <td>
                          <div className="btn-group">
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={busy}
                              onClick={() =>
                                runAction(
                                  () => api.recallToken(tok.id),
                                  `Recalled ${tok.displayCode}.`
                                )
                              }
                            >
                              Recall
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              disabled={busy}
                              onClick={() =>
                                runAction(
                                  () => api.completeToken(tok.id),
                                  `Closed ${tok.displayCode}.`
                                )
                              }
                            >
                              Close
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Side Column: QR Code & Recent Completed */}
        <div>
          <div className="card">
            <h2 className="card-title">Visitor Check-In QR Code</h2>
            <div className="qr-box">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt="Desk check-in QR code" />
              ) : (
                <p className="muted-text">Generating QR code...</p>
              )}
              <div className="qr-url">{joinUrl}</div>
            </div>
            <p className="form-hint" style={{ marginTop: 10 }}>
              Print or show this QR code at the desk. Visitors scan it to open the token form with{' '}
              <strong>{queueState?.service?.name || 'this desk'}</strong> pre-selected.
            </p>
          </div>

          <div className="card">
            <h2 className="card-title">Recently Closed Today</h2>
            {!queueState || queueState.completedToday.length === 0 ? (
              <p className="muted-text" style={{ margin: 0 }}>
                No completed tokens yet today.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Token</th>
                      <th>Visitor</th>
                      <th>Closed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {queueState.completedToday.slice(0, 8).map((tok) => (
                      <tr key={tok.id}>
                        <td><strong>{tok.displayCode}</strong></td>
                        <td>{tok.visitorName}</td>
                        <td>{formatTime(tok.completedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
