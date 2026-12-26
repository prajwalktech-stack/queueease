import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { getSocket } from '../socket';
import StatusBadge from '../components/StatusBadge';

const STORAGE_KEY = 'queueease_active_token';

function readSavedTicket() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeSavedTicket(payload) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors in restricted browsing modes.
  }
}

function clearSavedTicket() {
  localStorage.removeItem(STORAGE_KEY);
}

export default function VisitorPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [services, setServices] = useState([]);
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [visitorName, setVisitorName] = useState('');
  const [ticketData, setTicketData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [socketConnected, setSocketConnected] = useState(false);

  const syncTicketFromServer = useCallback(
    async (publicId, { silentIfOffline = false } = {}) => {
      try {
        const data = await api.getTokenByPublicId(publicId);
        // Clear old closed tokens from previous days so the visitor starts fresh.
        if (
          data.isToday === false &&
          (data.token.status === 'completed' || data.token.status === 'cancelled')
        ) {
          clearSavedTicket();
          setTicketData(null);
          return;
        }
        setTicketData({ token: data.token, queue: data.queue });
        writeSavedTicket({
          publicId: data.token.publicId,
          serviceId: data.token.serviceId,
          snapshot: { token: data.token, queue: data.queue }
        });
        setError('');
        setNotice((prev) => (prev.startsWith('Connection lost') ? '' : prev));
      } catch (err) {
        if (err.status === 404) {
          clearSavedTicket();
          setTicketData(null);
          return;
        }
        if (err.isNetworkError || silentIfOffline) {
          setNotice(
            'Connection lost — showing your last saved token details. Updates will resume automatically.'
          );
          return;
        }
        setError(err.message);
      }
    },
    []
  );

  // Initial load: fetch service desks and restore any active token.
  useEffect(() => {
    let active = true;

    async function bootstrap() {
      setLoading(true);
      const urlServiceId = searchParams.get('service');
      const urlTokenId = searchParams.get('token');
      const saved = readSavedTicket();

      // Show cached token immediately so refresh feels instant even offline.
      if (saved?.snapshot?.token) {
        setTicketData(saved.snapshot);
      }

      try {
        const svcResponse = await api.getServices();
        if (!active) return;
        setServices(svcResponse.services);

        const defaultService =
          svcResponse.services.find((s) => String(s.id) === String(urlServiceId)) ||
          svcResponse.services[0];
        if (defaultService) {
          setSelectedServiceId(String(defaultService.id));
        }
      } catch (err) {
        if (active && !saved?.snapshot) {
          setError(err.message);
        }
      }

      const tokenToRestore = urlTokenId || saved?.publicId;
      if (tokenToRestore && active) {
        await syncTicketFromServer(tokenToRestore, { silentIfOffline: Boolean(saved?.snapshot) });
      }

      if (active) setLoading(false);
    }

    bootstrap();

    return () => {
      active = false;
    };
  }, [syncTicketFromServer]);

  // Browser online/offline status listeners.
  useEffect(() => {
    function handleOnline() {
      setIsOnline(true);
      const saved = readSavedTicket();
      if (saved?.publicId) {
        syncTicketFromServer(saved.publicId, { silentIfOffline: true });
      }
    }

    function handleOffline() {
      setIsOnline(false);
      setNotice(
        'Connection lost — showing your last saved token details. Updates will resume automatically.'
      );
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncTicketFromServer]);

  // Real-time updates via Socket.IO for the visitor's active service desk.
  const activeServiceId = ticketData?.token?.serviceId;
  const activePublicId = ticketData?.token?.publicId;

  useEffect(() => {
    if (!activeServiceId || !activePublicId) return undefined;

    const socket = getSocket();

    function joinAndSync() {
      setSocketConnected(true);
      socket.emit('join:service', activeServiceId);
      syncTicketFromServer(activePublicId, { silentIfOffline: true });
    }

    function handleDisconnect() {
      setSocketConnected(false);
    }

    function handleQueueUpdated(event) {
      if (Number(event.serviceId) === Number(activeServiceId)) {
        syncTicketFromServer(activePublicId, { silentIfOffline: true });
      }
    }

    function handleTokenRecalled(event) {
      if (
        ticketData?.token?.displayCode &&
        event.displayCode === ticketData.token.displayCode
      ) {
        setNotice(`Your token ${event.displayCode} is being called again. Please proceed to the counter.`);
        syncTicketFromServer(activePublicId, { silentIfOffline: true });
      }
    }

    if (socket.connected) {
      joinAndSync();
    }

    socket.on('connect', joinAndSync);
    socket.on('disconnect', handleDisconnect);
    socket.on('queue:updated', handleQueueUpdated);
    socket.on('token:recalled', handleTokenRecalled);

    return () => {
      socket.emit('leave:service', activeServiceId);
      socket.off('connect', joinAndSync);
      socket.off('disconnect', handleDisconnect);
      socket.off('queue:updated', handleQueueUpdated);
      socket.off('token:recalled', handleTokenRecalled);
    };
  }, [activeServiceId, activePublicId, ticketData?.token?.displayCode, syncTicketFromServer]);

  async function handleIssueToken(e) {
    e.preventDefault();
    setError('');
    setNotice('');

    const trimmedName = visitorName.trim();
    if (!selectedServiceId) {
      setError('Please select a service desk.');
      return;
    }
    if (trimmedName.length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const data = await api.issueToken(Number(selectedServiceId), trimmedName);
      setTicketData({ token: data.token, queue: data.queue });
      writeSavedTicket({
        publicId: data.token.publicId,
        serviceId: data.token.serviceId,
        snapshot: { token: data.token, queue: data.queue }
      });
      setSearchParams({ token: data.token.publicId }, { replace: true });
      setVisitorName('');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelToken() {
    if (!ticketData?.token?.publicId) return;
    setSubmitting(true);
    setError('');
    try {
      const data = await api.cancelToken(ticketData.token.publicId);
      setTicketData({ token: data.token, queue: data.queue });
      writeSavedTicket({
        publicId: data.token.publicId,
        serviceId: data.token.serviceId,
        snapshot: { token: data.token, queue: data.queue }
      });
      setNotice('Your token has been cancelled.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function handleStartFresh() {
    clearSavedTicket();
    setTicketData(null);
    setNotice('');
    setError('');
    const nextParams = {};
    if (selectedServiceId) nextParams.service = selectedServiceId;
    setSearchParams(nextParams, { replace: true });
  }

  if (loading && !ticketData) {
    return (
      <div className="page-container narrow">
        <div className="card">
          <p className="muted-text" style={{ margin: 0 }}>
            Loading available service desks...
          </p>
        </div>
      </div>
    );
  }

  // Live Token Tracking View
  if (ticketData?.token) {
    const { token, queue } = ticketData;
    const isWaiting = token.status === 'waiting';
    const isServing = token.status === 'serving';
    const isSkipped = token.status === 'skipped';
    const isFinished = token.status === 'completed' || token.status === 'cancelled';

    return (
      <div className="page-container narrow">
        <div className="page-heading">
          <h1>Live Queue Status</h1>
          <p>
            <span className={`connection-dot ${isOnline && socketConnected ? '' : 'offline'}`} />
            {isOnline && socketConnected
              ? 'Live updates connected'
              : 'Reconnecting to live updates...'}
          </p>
        </div>

        {notice && <div className="alert alert-warning">{notice}</div>}
        {error && <div className="alert alert-error">{error}</div>}

        {isServing && (
          <div className="alert alert-success">
            <strong>It is your turn.</strong> Please proceed to{' '}
            <strong>{token.serviceName}</strong> with token{' '}
            <strong>{token.displayCode}</strong>.
          </div>
        )}

        {isSkipped && (
          <div className="alert alert-warning">
            Your token was skipped because you were not present when called. Please speak with the{' '}
            <strong>{token.serviceName}</strong> desk to be recalled.
          </div>
        )}

        <div className="card">
          <div className="ticket-hero">
            <div className="ticket-label">Your Token Number</div>
            <div className="ticket-code">{token.displayCode}</div>
            <div style={{ marginBottom: 8 }}>
              <StatusBadge status={token.status} />
            </div>
            <div className="muted-text">
              {token.visitorName} &middot; {token.serviceName}
            </div>
          </div>

          <div className="grid-3">
            <div className="stat-box">
              <div className="stat-value teal">{queue?.currentServing || '—'}</div>
              <div className="stat-caption">Now Serving</div>
            </div>
            <div className="stat-box">
              <div className="stat-value blue">
                {isWaiting ? `#${queue?.position ?? '—'}` : isServing ? 'Now' : '—'}
              </div>
              <div className="stat-caption">Your Position</div>
            </div>
            <div className="stat-box">
              <div className="stat-value">
                {isWaiting ? `~${queue?.estimatedWaitMinutes ?? 0} min` : '0 min'}
              </div>
              <div className="stat-caption">Estimated Wait</div>
            </div>
          </div>

          <p className="footer-note" style={{ marginTop: 18 }}>
            Your token is saved in this browser. You can refresh this page or return after a brief
            loss of internet and your status will be restored automatically.
          </p>

          <div className="btn-group" style={{ marginTop: 16, justifyContent: 'center' }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => syncTicketFromServer(token.publicId)}
            >
              Refresh Status
            </button>
            {isWaiting && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={handleCancelToken}
                disabled={submitting}
              >
                Leave Queue
              </button>
            )}
            {isFinished && (
              <button type="button" className="btn btn-primary btn-sm" onClick={handleStartFresh}>
                Get a New Token
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // New Token Request Form
  return (
    <div className="page-container narrow">
      <div className="page-heading">
        <h1>Get a Queue Token</h1>
        <p>Select your desk, enter your name, and track your live turn from your phone.</p>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        <form onSubmit={handleIssueToken}>
          <div className="form-group">
            <span className="form-label">1. Select Clinic or Office Desk</span>
            {services.length === 0 ? (
              <p className="muted-text">No active desks are available right now.</p>
            ) : (
              <div className="service-options">
                {services.map((svc) => {
                  const isSelected = String(svc.id) === String(selectedServiceId);
                  return (
                    <button
                      key={svc.id}
                      type="button"
                      className={`service-option ${isSelected ? 'selected' : ''}`}
                      onClick={() => setSelectedServiceId(String(svc.id))}
                    >
                      <span className="service-option-name">{svc.name}</span>
                      <span className="service-option-meta">
                        {svc.waitingCount} waiting &middot; ~{svc.avgServiceMinutes} min/visitor
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="visitor-name" className="form-label">
              2. Enter Your Name
            </label>
            <input
              id="visitor-name"
              type="text"
              className="form-input"
              placeholder="e.g., Priya Nair"
              value={visitorName}
              onChange={(e) => setVisitorName(e.target.value)}
              maxLength={80}
              required
            />
            <div className="form-hint">Token numbers reset automatically at the start of each day.</div>
          </div>

          <button
            type="submit"
            className="btn btn-primary btn-block"
            disabled={submitting || services.length === 0}
          >
            {submitting ? 'Generating Token...' : 'Get My Token'}
          </button>
        </form>
      </div>
    </div>
  );
}
