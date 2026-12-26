const express = require('express');
const { requireAuth } = require('../middleware/auth');
const {
  getStaffQueue,
  callNextToken,
  skipToken,
  recallToken,
  completeToken
} = require('../services/tokenService');
const { emitQueueUpdated, emitTokenRecalled } = require('../socket/socket');

const router = express.Router();

// Every staff queue action requires a valid JWT.
router.use(requireAuth);

router.get('/queue/:serviceId', async (req, res, next) => {
  try {
    const queueState = await getStaffQueue(req.params.serviceId);
    res.json(queueState);
  } catch (err) {
    next(err);
  }
});

router.post('/queue/:serviceId/call-next', async (req, res, next) => {
  try {
    const result = await callNextToken(req.params.serviceId, req.user.id);
    if (result.called) {
      emitQueueUpdated(result.called.serviceId, {
        action: 'called',
        displayCode: result.called.displayCode
      });
    }
    const queueState = await getStaffQueue(req.params.serviceId);
    res.json({
      ...queueState,
      called: result.called,
      message: result.message || null
    });
  } catch (err) {
    next(err);
  }
});

router.post('/tokens/:id/skip', async (req, res, next) => {
  try {
    const updated = await skipToken(req.params.id, req.user.id);
    emitQueueUpdated(updated.serviceId, {
      action: 'skipped',
      displayCode: updated.displayCode
    });
    const queueState = await getStaffQueue(updated.serviceId);
    res.json({ ...queueState, updated });
  } catch (err) {
    next(err);
  }
});

router.post('/tokens/:id/recall', async (req, res, next) => {
  try {
    const updated = await recallToken(req.params.id, req.user.id);
    emitQueueUpdated(updated.serviceId, {
      action: 'recalled',
      displayCode: updated.displayCode
    });
    emitTokenRecalled(updated.serviceId, updated);
    const queueState = await getStaffQueue(updated.serviceId);
    res.json({ ...queueState, updated });
  } catch (err) {
    next(err);
  }
});

router.post('/tokens/:id/complete', async (req, res, next) => {
  try {
    const updated = await completeToken(req.params.id, req.user.id);
    emitQueueUpdated(updated.serviceId, {
      action: 'completed',
      displayCode: updated.displayCode
    });
    const queueState = await getStaffQueue(updated.serviceId);
    res.json({ ...queueState, updated });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
