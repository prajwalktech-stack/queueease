import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { api } from '../api';
import { getSocket } from '../socket';

export default function DisplayPage() {
  const [searchParams] = useSearchParams();
  const serviceFilter = searchParams.get('service') || '';
  const [snapshot, setSnapshot] = useState(null);
  const [qrMap, setQrMap] = useState({});
  const [error, setError] = useState('');
  const [recallNotice, setRecallNotice] = useState('');
  const [clock, setClock] = useState(() => new Date());

  const loadSnapshot = useCallback(async () => {
    try {
      const data = await api.getDisplaySnapshot(serviceFilter);
      setSnapshot(data);
      setError('');

      const nextQrMap = {};
      await Promise.all(
        data.services.map(async (svc) => {
          const url = `${window.location.origin}/?service=${svc.id}`;
          nextQrMap[svc.id] = await QRCode.toDataURL(url, {
            width: 140,
            margin: 1,
            color: { dark: '#0B2545', light: '#FFFFFF' }
          });
        })
      );
      setQrMap(nextQrMap);
    } catch (err) {
      setError(err.message);
    }
  }, [serviceFilter]);

  useEffect(() => {
    loadSnapshot();
  }, [loadSnapshot]);

  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const socket = getSocket();

    function onConnect() {
      socket.emit('join:display');
      loadSnapshot();
    }

    function onQueueUpdated() {
      loadSnapshot();
    }

    function onTokenRecalled(event) {
      setRecallNotice(`Recall: Token ${event.displayCode} — please proceed to the counter.`);
      loadSnapshot();
      setTimeout(() => setRecallNotice(''), 8000);
    }

    if (socket.connected) {
      onConnect();
    }

    socket.on('connect', onConnect);
    socket.on('queue:updated', onQueueUpdated);
    socket.on('token:recalled', onTokenRecalled);

    return () => {
      socket.emit('leave:display');
      socket.off('connect', onConnect);
      socket.off('queue:updated', onQueueUpdated);
      socket.off('token:recalled', onTokenRecalled);
    };
  }, [loadSnapshot]);

  return (
    <div className="display-shell">
      <div className="display-grid" style={{ marginBottom: 16, display: 'block' }}>
        <div className="page-heading-row" style={{ marginBottom: 12 }}>
          <div>
            <h1>Now Serving — Public Display</h1>
            <p>Live queue board for visitors. Updates automatically in real time.</p>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0B2545' }}>
              {clock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </div>
            <div className="muted-text">{snapshot?.queueDate || clock.toISOString().slice(0, 10)}</div>
          </div>
        </div>

        {error && <div className="alert alert-error">{error}</div>}
        {recallNotice && <div className="alert alert-warning">{recallNotice}</div>}
      </div>

      {!snapshot ? (
        <div className="page-container">
          <div className="card">
            <p className="muted-text" style={{ margin: 0 }}>
              Loading live display...
            </p>
          </div>
        </div>
      ) : (
        <div className="display-grid">
          {snapshot.services.map((svc) => (
            <section key={svc.id} className="display-card">
              <div className="display-card-header">
                <h2>{svc.name}</h2>
                <span className="badge badge-waiting">{svc.waitingCount} Waiting</span>
              </div>

              <div className="display-now-box">
                <div className="display-now-label">Now Serving</div>
                <div className="display-now-code">
                  {svc.nowServing ? svc.nowServing.displayCode : '—'}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'flex-start' }}>
                <div style={{ flex: 1 }}>
                  <div className="form-label" style={{ marginBottom: 6 }}>
                    Next in Line
                  </div>
                  {svc.nextUp.length === 0 ? (
                    <p className="muted-text" style={{ margin: 0 }}>
                      No visitors waiting.
                    </p>
                  ) : (
                    <div className="display-next-row">
                      {svc.nextUp.map((item) => (
                        <span key={item.displayCode} className="display-chip">
                          {item.displayCode}
                        </span>
                      ))}
                    </div>
                  )}

                  {svc.skippedRecent.length > 0 && (
                    <div style={{ marginTop: 12 }}>
                      <div className="form-label" style={{ marginBottom: 6 }}>
                        Recently Skipped
                      </div>
                      <div className="display-next-row">
                        {svc.skippedRecent.map((item) => (
                          <span key={item.displayCode} className="display-chip skipped">
                            {item.displayCode}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {qrMap[svc.id] && (
                  <div style={{ textAlign: 'center', flexShrink: 0 }}>
                    <img
                      src={qrMap[svc.id]}
                      alt={`QR code to join ${svc.name}`}
                      width={96}
                      height={96}
                      style={{ display: 'block', border: '1px solid #E5E7EB', borderRadius: 4 }}
                    />
                    <span className="form-hint" style={{ display: 'block', marginTop: 4 }}>
                      Scan to join
                    </span>
                  </div>
                )}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
