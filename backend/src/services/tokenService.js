const crypto = require('crypto');
const db = require('../config/db');
const env = require('../config/env');
const {
  parsePositiveInt,
  validateVisitorName,
  validateUuid
} = require('../utils/validators');

function createHttpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function formatDisplayCode(serviceCode, tokenNumber) {
  return `${serviceCode}-${String(tokenNumber).padStart(3, '0')}`;
}

function formatDateOnly(value) {
  if (!value) return null;
  if (typeof value === 'string') return value.slice(0, 10);
  if (value instanceof Date) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return String(value).slice(0, 10);
}

function mapTokenRow(row) {
  return {
    id: Number(row.id),
    publicId: row.public_id,
    serviceId: Number(row.service_id),
    serviceCode: row.service_code,
    serviceName: row.service_name,
    queueDate: formatDateOnly(row.queue_date),
    tokenNumber: Number(row.token_number),
    displayCode: row.display_code,
    visitorName: row.visitor_name,
    status: row.status,
    recallCount: Number(row.recall_count || 0),
    createdAt: row.created_at,
    calledAt: row.called_at,
    completedAt: row.completed_at
  };
}

async function getTodayDateString(client, timezone = env.appTimezone) {
  const result = await client.query(
    `SELECT TO_CHAR((NOW() AT TIME ZONE $1)::date, 'YYYY-MM-DD') AS today`,
    [timezone]
  );
  return result.rows[0].today;
}

/**
 * Generates a unique, daily-resetting token inside a PostgreSQL transaction.
 * Using INSERT ... ON CONFLICT DO UPDATE on daily_counters takes a row-level
 * lock on (service_id, queue_date), guaranteeing two concurrent visitors can
 * never receive the same token number.
 */
async function issueToken(
  { serviceId: rawServiceId, visitorName: rawName },
  options = {}
) {
  const serviceId = parsePositiveInt(rawServiceId, 'serviceId');
  const visitorName = validateVisitorName(rawName);
  const database = options.db || db;
  const timezone = options.timezone || env.appTimezone;
  const queueDateOverride = options.queueDate || null;

  const client = await database.getClient();
  try {
    await client.query('BEGIN');

    const serviceResult = await client.query(
      `SELECT id, code, name, avg_service_minutes, is_active
       FROM services
       WHERE id = $1`,
      [serviceId]
    );

    if (serviceResult.rowCount === 0 || !serviceResult.rows[0].is_active) {
      throw createHttpError(404, 'Selected service desk was not found or is inactive.');
    }

    const service = serviceResult.rows[0];
    const queueDate =
      queueDateOverride || (await getTodayDateString(client, timezone));

    const counterResult = await client.query(
      `INSERT INTO daily_counters (service_id, queue_date, last_number)
       VALUES ($1, $2::date, 1)
       ON CONFLICT (service_id, queue_date)
       DO UPDATE SET last_number = daily_counters.last_number + 1
       RETURNING last_number`,
      [serviceId, queueDate]
    );

    const tokenNumber = Number(counterResult.rows[0].last_number);
    const displayCode = formatDisplayCode(service.code, tokenNumber);
    const publicId = crypto.randomUUID();

    const insertResult = await client.query(
      `INSERT INTO tokens (
         public_id, service_id, queue_date, token_number, display_code, visitor_name, status
       )
       VALUES ($1, $2, $3::date, $4, $5, $6, 'waiting')
       RETURNING id, public_id, service_id, TO_CHAR(queue_date, 'YYYY-MM-DD') AS queue_date,
                 token_number, display_code, visitor_name, status, recall_count,
                 created_at, called_at, completed_at`,
      [publicId, serviceId, queueDate, tokenNumber, displayCode, visitorName]
    );

    const tokenRow = insertResult.rows[0];

    const queueSnapshot = await getQueueSnapshotForToken(client, tokenRow, service);

    await client.query('COMMIT');

    return {
      token: mapTokenRow({
        ...tokenRow,
        service_code: service.code,
        service_name: service.name
      }),
      queue: queueSnapshot
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function getQueueSnapshotForToken(client, tokenRow, service) {
  const servingResult = await client.query(
    `SELECT display_code, token_number, called_at
     FROM tokens
     WHERE service_id = $1
       AND queue_date = $2::date
       AND status = 'serving'
     ORDER BY called_at DESC NULLS LAST, token_number DESC
     LIMIT 1`,
    [tokenRow.service_id, tokenRow.queue_date]
  );

  const avgMinutes = Number(service.avg_service_minutes);
  const currentServing =
    servingResult.rowCount > 0 ? servingResult.rows[0].display_code : null;

  let position = 0;
  let waitingAhead = 0;
  let estimatedWaitMinutes = 0;

  if (tokenRow.status === 'waiting') {
    const aheadResult = await client.query(
      `SELECT COUNT(*)::int AS ahead_count
       FROM tokens
       WHERE service_id = $1
         AND queue_date = $2::date
         AND status = 'waiting'
         AND token_number < $3`,
      [tokenRow.service_id, tokenRow.queue_date, tokenRow.token_number]
    );
    waitingAhead = Number(aheadResult.rows[0].ahead_count);
    position = waitingAhead + 1;
    // Include the currently served visitor if someone is at the counter now.
    const activeOffset = currentServing ? 1 : 0;
    estimatedWaitMinutes = (waitingAhead + activeOffset) * avgMinutes;
  }

  return {
    currentServing,
    position,
    waitingAhead,
    estimatedWaitMinutes,
    avgServiceMinutes: avgMinutes
  };
}

async function getTokenByPublicId(rawPublicId) {
  const publicId = validateUuid(rawPublicId, 'token ID');

  const result = await db.query(
    `SELECT t.id, t.public_id, t.service_id, TO_CHAR(t.queue_date, 'YYYY-MM-DD') AS queue_date,
            t.token_number, t.display_code, t.visitor_name, t.status, t.recall_count,
            t.created_at, t.called_at, t.completed_at,
            s.code AS service_code, s.name AS service_name, s.avg_service_minutes
     FROM tokens t
     JOIN services s ON s.id = t.service_id
     WHERE t.public_id = $1`,
    [publicId]
  );

  if (result.rowCount === 0) {
    throw createHttpError(404, 'Token not found.');
  }

  const row = result.rows[0];
  const today = await getTodayDateString(db);
  const queue = await getQueueSnapshotForToken(db, row, {
    avg_service_minutes: row.avg_service_minutes
  });

  return {
    token: mapTokenRow(row),
    queue,
    isToday: formatDateOnly(row.queue_date) === today
  };
}

async function cancelVisitorToken(rawPublicId) {
  const publicId = validateUuid(rawPublicId, 'token ID');

  const result = await db.query(
    `UPDATE tokens t
     SET status = 'cancelled', completed_at = NOW()
     FROM services s
     WHERE t.service_id = s.id
       AND t.public_id = $1
       AND t.status = 'waiting'
     RETURNING t.id, t.public_id, t.service_id, TO_CHAR(t.queue_date, 'YYYY-MM-DD') AS queue_date,
               t.token_number, t.display_code, t.visitor_name, t.status, t.recall_count,
               t.created_at, t.called_at, t.completed_at,
               s.code AS service_code, s.name AS service_name, s.avg_service_minutes`,
    [publicId]
  );

  if (result.rowCount === 0) {
    throw createHttpError(
      409,
      'Only a waiting token can be cancelled (it may already be called or closed).'
    );
  }

  const row = result.rows[0];
  const queue = await getQueueSnapshotForToken(db, row, {
    avg_service_minutes: row.avg_service_minutes
  });

  return {
    token: mapTokenRow(row),
    queue
  };
}

async function listServicesWithSummary() {
  const today = await getTodayDateString(db);

  const result = await db.query(
    `SELECT s.id, s.code, s.name, s.description, s.avg_service_minutes,
            COALESCE(w.waiting_count, 0)::int AS waiting_count,
            cur.display_code AS current_token
     FROM services s
     LEFT JOIN (
       SELECT service_id, COUNT(*) AS waiting_count
       FROM tokens
       WHERE queue_date = $1::date AND status = 'waiting'
       GROUP BY service_id
     ) w ON w.service_id = s.id
     LEFT JOIN LATERAL (
       SELECT display_code
       FROM tokens
       WHERE service_id = s.id
         AND queue_date = $1::date
         AND status = 'serving'
       ORDER BY called_at DESC NULLS LAST, token_number DESC
       LIMIT 1
     ) cur ON TRUE
     WHERE s.is_active = TRUE
     ORDER BY s.id ASC`,
    [today]
  );

  return result.rows.map((row) => ({
    id: Number(row.id),
    code: row.code,
    name: row.name,
    description: row.description,
    avgServiceMinutes: Number(row.avg_service_minutes),
    waitingCount: Number(row.waiting_count),
    currentToken: row.current_token || null
  }));
}

async function getDisplaySnapshot(rawServiceId) {
  const today = await getTodayDateString(db);
  const params = [today];
  let filterSql = '';

  if (rawServiceId !== undefined && rawServiceId !== '') {
    const serviceId = parsePositiveInt(rawServiceId, 'serviceId');
    params.push(serviceId);
    filterSql = 'AND s.id = $2';
  }

  const servicesResult = await db.query(
    `SELECT s.id, s.code, s.name, s.description, s.avg_service_minutes
     FROM services s
     WHERE s.is_active = TRUE ${filterSql}
     ORDER BY s.id ASC`,
    params
  );

  const tokensResult = await db.query(
    `SELECT t.id, t.service_id, t.token_number, t.display_code, t.status,
            t.recall_count, t.called_at, s.code AS service_code, s.name AS service_name
     FROM tokens t
     JOIN services s ON s.id = t.service_id
     WHERE t.queue_date = $1::date
       AND t.status IN ('serving', 'waiting', 'skipped')
       ${filterSql}
     ORDER BY t.service_id ASC, t.token_number ASC`,
    params
  );

  const grouped = new Map();
  for (const svc of servicesResult.rows) {
    grouped.set(Number(svc.id), {
      id: Number(svc.id),
      code: svc.code,
      name: svc.name,
      description: svc.description,
      avgServiceMinutes: Number(svc.avg_service_minutes),
      nowServing: null,
      waitingCount: 0,
      nextUp: [],
      skippedRecent: []
    });
  }

  for (const row of tokensResult.rows) {
    const entry = grouped.get(Number(row.service_id));
    if (!entry) continue;

    if (row.status === 'serving') {
      entry.nowServing = {
        displayCode: row.display_code,
        tokenNumber: Number(row.token_number),
        recallCount: Number(row.recall_count || 0),
        calledAt: row.called_at
      };
    } else if (row.status === 'waiting') {
      entry.waitingCount += 1;
      if (entry.nextUp.length < 5) {
        entry.nextUp.push({
          displayCode: row.display_code,
          tokenNumber: Number(row.token_number)
        });
      }
    } else if (row.status === 'skipped' && entry.skippedRecent.length < 4) {
      entry.skippedRecent.push({
        displayCode: row.display_code,
        tokenNumber: Number(row.token_number)
      });
    }
  }

  return {
    queueDate: today,
    generatedAt: new Date().toISOString(),
    services: Array.from(grouped.values())
  };
}

async function getStaffQueue(rawServiceId) {
  const serviceId = parsePositiveInt(rawServiceId, 'serviceId');
  const today = await getTodayDateString(db);

  const serviceResult = await db.query(
    `SELECT id, code, name, description, avg_service_minutes
     FROM services
     WHERE id = $1 AND is_active = TRUE`,
    [serviceId]
  );

  if (serviceResult.rowCount === 0) {
    throw createHttpError(404, 'Service desk not found.');
  }

  const tokensResult = await db.query(
    `SELECT t.id, t.public_id, t.service_id, TO_CHAR(t.queue_date, 'YYYY-MM-DD') AS queue_date,
            t.token_number, t.display_code, t.visitor_name, t.status, t.recall_count,
            t.created_at, t.called_at, t.completed_at,
            s.code AS service_code, s.name AS service_name
     FROM tokens t
     JOIN services s ON s.id = t.service_id
     WHERE t.service_id = $1 AND t.queue_date = $2::date
     ORDER BY t.token_number ASC`,
    [serviceId, today]
  );

  let serving = null;
  const waiting = [];
  const skipped = [];
  const completedToday = [];

  for (const row of tokensResult.rows) {
    const mapped = mapTokenRow(row);
    if (mapped.status === 'serving') serving = mapped;
    else if (mapped.status === 'waiting') waiting.push(mapped);
    else if (mapped.status === 'skipped') skipped.push(mapped);
    else if (mapped.status === 'completed') completedToday.push(mapped);
  }

  const svc = serviceResult.rows[0];
  return {
    queueDate: today,
    service: {
      id: Number(svc.id),
      code: svc.code,
      name: svc.name,
      description: svc.description,
      avgServiceMinutes: Number(svc.avg_service_minutes)
    },
    serving,
    waiting,
    skipped,
    completedToday: completedToday.reverse().slice(0, 15),
    stats: {
      waitingCount: waiting.length,
      skippedCount: skipped.length,
      completedCount: completedToday.length
    }
  };
}

async function callNextToken(rawServiceId, staffUserId) {
  const serviceId = parsePositiveInt(rawServiceId, 'serviceId');
  const client = await db.getClient();

  try {
    await client.query('BEGIN');
    const today = await getTodayDateString(client);

    // FOR UPDATE SKIP LOCKED ensures two staff members clicking "Call Next"
    // at the same instant never pull the same visitor token.
    const nextResult = await client.query(
      `SELECT id
       FROM tokens
       WHERE service_id = $1
         AND queue_date = $2::date
         AND status = 'waiting'
       ORDER BY token_number ASC
       LIMIT 1
       FOR UPDATE SKIP LOCKED`,
      [serviceId, today]
    );

    if (nextResult.rowCount === 0) {
      await client.query('COMMIT');
      return { called: null, message: 'No waiting visitors in this queue.' };
    }

    const nextId = nextResult.rows[0].id;

    // Close any currently serving token before calling the next visitor.
    await client.query(
      `UPDATE tokens
       SET status = 'completed', completed_at = NOW()
       WHERE service_id = $1
         AND queue_date = $2::date
         AND status = 'serving'`,
      [serviceId, today]
    );

    const updatedResult = await client.query(
      `UPDATE tokens t
       SET status = 'serving', called_at = NOW(), served_by = $2
       FROM services s
       WHERE t.id = $1 AND t.service_id = s.id
       RETURNING t.id, t.public_id, t.service_id, TO_CHAR(t.queue_date, 'YYYY-MM-DD') AS queue_date,
                 t.token_number, t.display_code, t.visitor_name, t.status, t.recall_count,
                 t.created_at, t.called_at, t.completed_at,
                 s.code AS service_code, s.name AS service_name`,
      [nextId, staffUserId]
    );

    await client.query('COMMIT');
    return { called: mapTokenRow(updatedResult.rows[0]) };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function skipToken(rawTokenId, staffUserId) {
  const tokenId = parsePositiveInt(rawTokenId, 'tokenId');

  const result = await db.query(
    `UPDATE tokens t
     SET status = 'skipped', served_by = $2
     FROM services s
     WHERE t.id = $1
       AND t.service_id = s.id
       AND t.status IN ('serving', 'waiting')
     RETURNING t.id, t.public_id, t.service_id, TO_CHAR(t.queue_date, 'YYYY-MM-DD') AS queue_date,
               t.token_number, t.display_code, t.visitor_name, t.status, t.recall_count,
               t.created_at, t.called_at, t.completed_at,
               s.code AS service_code, s.name AS service_name`,
    [tokenId, staffUserId]
  );

  if (result.rowCount === 0) {
    throw createHttpError(404, 'Active waiting or serving token not found.');
  }

  return mapTokenRow(result.rows[0]);
}

async function recallToken(rawTokenId, staffUserId) {
  const tokenId = parsePositiveInt(rawTokenId, 'tokenId');
  const client = await db.getClient();

  try {
    await client.query('BEGIN');

    const targetResult = await client.query(
      `SELECT id, service_id, TO_CHAR(queue_date, 'YYYY-MM-DD') AS queue_date, status
       FROM tokens
       WHERE id = $1
       FOR UPDATE`,
      [tokenId]
    );

    if (targetResult.rowCount === 0) {
      throw createHttpError(404, 'Token not found.');
    }

    const target = targetResult.rows[0];
    if (!['skipped', 'serving'].includes(target.status)) {
      throw createHttpError(409, 'Only a skipped or currently serving token can be recalled.');
    }

    if (target.status === 'skipped') {
      const servingCheck = await client.query(
        `SELECT display_code
         FROM tokens
         WHERE service_id = $1
           AND queue_date = $2::date
           AND status = 'serving'
         LIMIT 1`,
        [target.service_id, target.queue_date]
      );

      if (servingCheck.rowCount > 0) {
        throw createHttpError(
          409,
          `Complete or skip ${servingCheck.rows[0].display_code} before recalling another token.`
        );
      }
    }

    const updatedResult = await client.query(
      `UPDATE tokens t
       SET status = 'serving',
           called_at = NOW(),
           recall_count = t.recall_count + 1,
           served_by = $2
       FROM services s
       WHERE t.id = $1 AND t.service_id = s.id
       RETURNING t.id, t.public_id, t.service_id, TO_CHAR(t.queue_date, 'YYYY-MM-DD') AS queue_date,
                 t.token_number, t.display_code, t.visitor_name, t.status, t.recall_count,
                 t.created_at, t.called_at, t.completed_at,
                 s.code AS service_code, s.name AS service_name`,
      [tokenId, staffUserId]
    );

    await client.query('COMMIT');
    return mapTokenRow(updatedResult.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function completeToken(rawTokenId, staffUserId) {
  const tokenId = parsePositiveInt(rawTokenId, 'tokenId');

  const result = await db.query(
    `UPDATE tokens t
     SET status = 'completed',
         completed_at = NOW(),
         served_by = $2
     FROM services s
     WHERE t.id = $1
       AND t.service_id = s.id
       AND t.status IN ('serving', 'skipped')
     RETURNING t.id, t.public_id, t.service_id, TO_CHAR(t.queue_date, 'YYYY-MM-DD') AS queue_date,
               t.token_number, t.display_code, t.visitor_name, t.status, t.recall_count,
               t.created_at, t.called_at, t.completed_at,
               s.code AS service_code, s.name AS service_name`,
    [tokenId, staffUserId]
  );

  if (result.rowCount === 0) {
    throw createHttpError(404, 'Serving or skipped token not found.');
  }

  return mapTokenRow(result.rows[0]);
}

module.exports = {
  formatDisplayCode,
  issueToken,
  getTokenByPublicId,
  cancelVisitorToken,
  listServicesWithSummary,
  getDisplaySnapshot,
  getStaffQueue,
  callNextToken,
  skipToken,
  recallToken,
  completeToken
};
