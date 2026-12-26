const db = require('../config/db');
const env = require('../config/env');
const { parsePositiveInt, parseReportDays } = require('../utils/validators');

function formatHourLabel(hour) {
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const display = hour % 12 === 0 ? 12 : hour % 12;
  return `${display}:00 ${suffix}`;
}

async function getReportsSummary({ days: rawDays, serviceId: rawServiceId }) {
  const days = parseReportDays(rawDays);
  const timezone = env.appTimezone;
  const params = [timezone, days - 1];
  let serviceFilter = '';

  if (rawServiceId !== undefined && rawServiceId !== '') {
    const serviceId = parsePositiveInt(rawServiceId, 'serviceId');
    params.push(serviceId);
    serviceFilter = 'AND service_id = $3';
  }

  const overviewResult = await db.query(
    `SELECT
       COUNT(*)::int AS total_tokens,
       COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_tokens,
       COUNT(*) FILTER (WHERE status = 'skipped')::int AS skipped_tokens,
       COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled_tokens,
       COUNT(*) FILTER (WHERE status = 'waiting' AND queue_date = (NOW() AT TIME ZONE $1)::date)::int AS waiting_now,
       ROUND((AVG(EXTRACT(EPOCH FROM (called_at - created_at)) / 60.0)
         FILTER (WHERE called_at IS NOT NULL AND called_at >= created_at))::numeric, 1) AS avg_wait_minutes
     FROM tokens
     WHERE queue_date >= ((NOW() AT TIME ZONE $1)::date - ($2::int))
       ${serviceFilter}`,
    params
  );

  const perDayResult = await db.query(
    `SELECT
       TO_CHAR(queue_date, 'YYYY-MM-DD') AS date,
       COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE status = 'completed')::int AS completed,
       COUNT(*) FILTER (WHERE status = 'skipped')::int AS skipped,
       ROUND((AVG(EXTRACT(EPOCH FROM (called_at - created_at)) / 60.0)
         FILTER (WHERE called_at IS NOT NULL AND called_at >= created_at))::numeric, 1) AS avg_wait_minutes
     FROM tokens
     WHERE queue_date >= ((NOW() AT TIME ZONE $1)::date - ($2::int))
       ${serviceFilter}
     GROUP BY queue_date
     ORDER BY queue_date ASC`,
    params
  );

  const peakHoursResult = await db.query(
    `SELECT
       EXTRACT(HOUR FROM (created_at AT TIME ZONE $1))::int AS hour,
       COUNT(*)::int AS count
     FROM tokens
     WHERE queue_date >= ((NOW() AT TIME ZONE $1)::date - ($2::int))
       ${serviceFilter}
     GROUP BY hour
     ORDER BY hour ASC`,
    params
  );

  const ov = overviewResult.rows[0];
  const peakHours = peakHoursResult.rows.map((row) => ({
    hour: Number(row.hour),
    label: formatHourLabel(Number(row.hour)),
    count: Number(row.count)
  }));

  let busiestHour = null;
  for (const entry of peakHours) {
    if (!busiestHour || entry.count > busiestHour.count) {
      busiestHour = entry;
    }
  }

  return {
    days,
    serviceId: rawServiceId ? Number(rawServiceId) : null,
    overview: {
      totalTokens: Number(ov.total_tokens),
      completedTokens: Number(ov.completed_tokens),
      skippedTokens: Number(ov.skipped_tokens),
      cancelledTokens: Number(ov.cancelled_tokens),
      waitingNow: Number(ov.waiting_now),
      avgWaitMinutes: ov.avg_wait_minutes !== null ? Number(ov.avg_wait_minutes) : 0,
      busiestHour
    },
    tokensPerDay: perDayResult.rows.map((row) => ({
      date: row.date,
      total: Number(row.total),
      completed: Number(row.completed),
      skipped: Number(row.skipped),
      avgWaitMinutes: row.avg_wait_minutes !== null ? Number(row.avg_wait_minutes) : 0
    })),
    peakHours
  };
}

module.exports = {
  getReportsSummary
};
