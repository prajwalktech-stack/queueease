import React from 'react';

const STATUS_LABELS = {
  waiting: 'Waiting',
  serving: 'Now Serving',
  skipped: 'Skipped',
  completed: 'Completed',
  cancelled: 'Cancelled'
};

export default function StatusBadge({ status }) {
  const safeStatus = STATUS_LABELS[status] ? status : 'waiting';
  return <span className={`badge badge-${safeStatus}`}>{STATUS_LABELS[safeStatus]}</span>;
}
