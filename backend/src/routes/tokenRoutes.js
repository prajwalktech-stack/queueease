const express = require('express');
const rateLimit = require('express-rate-limit');
const {
  issueToken,
  getTokenByPublicId,
  cancelVisitorToken
} = require('../services/tokenService');
const { emitQueueUpdated } = require('../socket/socket');

const router = express.Router();

const tokenIssueLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many token requests from this device. Please wait a moment.' }
});

router.post('/', tokenIssueLimiter, async (req, res, next) => {
  try {
    const result = await issueToken({
      serviceId: req.body?.serviceId,
      visitorName: req.body?.visitorName
    });

    emitQueueUpdated(result.token.serviceId, {
      action: 'issued',
      displayCode: result.token.displayCode
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/:publicId', async (req, res, next) => {
  try {
    const result = await getTokenByPublicId(req.params.publicId);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/:publicId/cancel', async (req, res, next) => {
  try {
    const result = await cancelVisitorToken(req.params.publicId);

    emitQueueUpdated(result.token.serviceId, {
      action: 'cancelled',
      displayCode: result.token.displayCode
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
