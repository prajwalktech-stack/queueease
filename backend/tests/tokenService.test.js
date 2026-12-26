const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

// Ensure unit tests can import tokenService without requiring a live .env file.
// Production startup still strictly requires DATABASE_URL and JWT_SECRET.
process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://test:test@localhost:5432/queueease_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'unit-test-only-secret';

const { issueToken, formatDisplayCode } = require('../src/services/tokenService');

/**
 * In-memory mock simulating PostgreSQL transactions, daily_counters locking,
 * and unique constraints so token generation rules can be verified reliably
 * without requiring an external database.
 */
function createMockDb({ failOnTokenInsert = false } = {}) {
  const services = new Map([
    [1, { id: 1, code: 'GEN', name: 'General Clinic', avg_service_minutes: 6, is_active: true }]
  ]);
  const counters = new Map(); // key: `${serviceId}:${queueDate}` -> number
  const tokens = [];
  let nextTokenRowId = 1;
  let releasedCount = 0;

  return {
    get stats() {
      return { counters: new Map(counters), tokens: [...tokens], releasedCount };
    },
    async getClient() {
      let inTx = false;
      let txCountersBackup = null;
      let txTokensBackupLen = 0;
      const events = [];

      return {
        events,
        async query(sql, params = []) {
          const text = sql.trim();

          if (text === 'BEGIN') {
            inTx = true;
            txCountersBackup = new Map(counters);
            txTokensBackupLen = tokens.length;
            events.push('BEGIN');
            return { rowCount: 0, rows: [] };
          }

          if (text === 'COMMIT') {
            inTx = false;
            txCountersBackup = null;
            events.push('COMMIT');
            return { rowCount: 0, rows: [] };
          }

          if (text === 'ROLLBACK') {
            if (inTx && txCountersBackup) {
              counters.clear();
              for (const [k, v] of txCountersBackup.entries()) counters.set(k, v);
              tokens.length = txTokensBackupLen;
            }
            inTx = false;
            events.push('ROLLBACK');
            return { rowCount: 0, rows: [] };
          }

          if (text.includes('FROM services')) {
            const svc = services.get(Number(params[0]));
            return svc ? { rowCount: 1, rows: [svc] } : { rowCount: 0, rows: [] };
          }

          if (text.includes('INSERT INTO daily_counters')) {
            const [serviceId, queueDate] = params;
            const key = `${serviceId}:${queueDate}`;
            const next = (counters.get(key) || 0) + 1;
            counters.set(key, next);
            return { rowCount: 1, rows: [{ last_number: next }] };
          }

          if (text.includes('INSERT INTO tokens')) {
            if (failOnTokenInsert) {
              throw new Error('Simulated insert failure');
            }
            const [publicId, serviceId, queueDate, tokenNumber, displayCode, visitorName] = params;
            const row = {
              id: nextTokenRowId++,
              public_id: publicId,
              service_id: serviceId,
              queue_date: queueDate,
              token_number: tokenNumber,
              display_code: displayCode,
              visitor_name: visitorName,
              status: 'waiting',
              recall_count: 0,
              created_at: new Date().toISOString(),
              called_at: null,
              completed_at: null
            };
            tokens.push(row);
            return { rowCount: 1, rows: [row] };
          }

          if (text.includes("status = 'serving'")) {
            const [serviceId, queueDate] = params;
            const serving = tokens.find(
              (t) =>
                t.service_id === Number(serviceId) &&
                t.queue_date === queueDate &&
                t.status === 'serving'
            );
            return serving ? { rowCount: 1, rows: [serving] } : { rowCount: 0, rows: [] };
          }

          if (text.includes('COUNT(*)::int AS ahead_count')) {
            const [serviceId, queueDate, tokenNumber] = params;
            const ahead = tokens.filter(
              (t) =>
                t.service_id === Number(serviceId) &&
                t.queue_date === queueDate &&
                t.status === 'waiting' &&
                t.token_number < Number(tokenNumber)
            ).length;
            return { rowCount: 1, rows: [{ ahead_count: ahead }] };
          }

          throw new Error(`Unexpected SQL in mock: ${text}`);
        },
        release() {
          releasedCount += 1;
        }
      };
    }
  };
}

describe('Token generation unit tests', () => {
  test('formatDisplayCode pads numbers to 3 digits', () => {
    assert.equal(formatDisplayCode('GEN', 1), 'GEN-001');
    assert.equal(formatDisplayCode('REG', 42), 'REG-042');
    assert.equal(formatDisplayCode('ACC', 1005), 'ACC-1005');
  });

  test('issues sequential tokens and calculates position & wait time', async () => {
    const mockDb = createMockDb();

    const first = await issueToken(
      { serviceId: 1, visitorName: 'Aarav Mehta' },
      { db: mockDb, queueDate: '2026-12-25' }
    );
    const second = await issueToken(
      { serviceId: 1, visitorName: 'Priya Nair' },
      { db: mockDb, queueDate: '2026-12-25' }
    );

    assert.equal(first.token.tokenNumber, 1);
    assert.equal(first.token.displayCode, 'GEN-001');
    assert.equal(first.queue.position, 1);
    assert.equal(first.queue.estimatedWaitMinutes, 0);

    assert.equal(second.token.tokenNumber, 2);
    assert.equal(second.token.displayCode, 'GEN-002');
    assert.equal(second.queue.position, 2);
    assert.equal(second.queue.waitingAhead, 1);
    assert.equal(second.queue.estimatedWaitMinutes, 6);
    assert.equal(mockDb.stats.releasedCount, 2);
  });

  test('resets token numbers to 1 on a new day', async () => {
    const mockDb = createMockDb();

    const day1First = await issueToken(
      { serviceId: 1, visitorName: 'Visitor One' },
      { db: mockDb, queueDate: '2026-12-25' }
    );
    const day1Second = await issueToken(
      { serviceId: 1, visitorName: 'Visitor Two' },
      { db: mockDb, queueDate: '2026-12-25' }
    );
    const day2First = await issueToken(
      { serviceId: 1, visitorName: 'Visitor Three' },
      { db: mockDb, queueDate: '2026-12-26' }
    );

    assert.equal(day1First.token.tokenNumber, 1);
    assert.equal(day1Second.token.tokenNumber, 2);
    assert.equal(day2First.token.tokenNumber, 1);
    assert.equal(day2First.token.displayCode, 'GEN-001');
  });

  test('rolls back transaction and releases client when insert fails', async () => {
    const mockDb = createMockDb({ failOnTokenInsert: true });

    await assert.rejects(
      () =>
        issueToken(
          { serviceId: 1, visitorName: 'Failure Case' },
          { db: mockDb, queueDate: '2026-12-25' }
        ),
      /Simulated insert failure/
    );

    assert.equal(mockDb.stats.tokens.length, 0);
    assert.equal(mockDb.stats.counters.size, 0);
    assert.equal(mockDb.stats.releasedCount, 1);
  });

  test('rejects invalid visitor names and service IDs before touching DB', async () => {
    const mockDb = createMockDb();

    await assert.rejects(
      () => issueToken({ serviceId: 1, visitorName: 'A' }, { db: mockDb }),
      /at least 2 characters/
    );
    await assert.rejects(
      () => issueToken({ serviceId: -5, visitorName: 'Valid Name' }, { db: mockDb }),
      /positive integer/
    );
    assert.equal(mockDb.stats.releasedCount, 0);
  });
});

describe('PostgreSQL concurrency integration test', () => {
  const testDbUrl = process.env.TEST_DATABASE_URL;

  test(
    '25 simultaneous requests produce strictly unique numbers 1..25',
    { skip: !testDbUrl ? 'Set TEST_DATABASE_URL to run live PostgreSQL concurrency test' : false },
    async () => {
      const { Pool } = require('pg');
      const pool = new Pool({ connectionString: testDbUrl });

      try {
        const svcRes = await pool.query(
          `INSERT INTO services (code, name, avg_service_minutes)
           VALUES ($1, $2, 5)
           RETURNING id`,
          [`TST${Date.now().toString().slice(-5)}`, 'Concurrency Test Desk']
        );
        const testServiceId = svcRes.rows[0].id;
        const testDate = '2099-01-01';

        try {
          const requests = Array.from({ length: 25 }, (_, i) =>
            issueToken(
              { serviceId: testServiceId, visitorName: `Concurrent Visitor ${i + 1}` },
              { db: { getClient: () => pool.connect() }, queueDate: testDate }
            )
          );

          const results = await Promise.all(requests);
          const numbers = results.map((r) => r.token.tokenNumber).sort((a, b) => a - b);
          const uniqueNumbers = new Set(numbers);

          assert.equal(results.length, 25);
          assert.equal(uniqueNumbers.size, 25);
          assert.deepEqual(
            numbers,
            Array.from({ length: 25 }, (_, i) => i + 1)
          );
        } finally {
          await pool.query('DELETE FROM tokens WHERE service_id = $1', [testServiceId]);
          await pool.query('DELETE FROM daily_counters WHERE service_id = $1', [testServiceId]);
          await pool.query('DELETE FROM services WHERE id = $1', [testServiceId]);
        }
      } finally {
        await pool.end();
      }
    }
  );
});
