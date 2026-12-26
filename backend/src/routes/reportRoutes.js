const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { getReportsSummary } = require('../services/reportService');

const router = express.Router();

router.use(requireAuth);

router.get('/summary', async (req, res, next) => {
  try {
    const report = await getReportsSummary({
      days: req.query.days,
      serviceId: req.query.serviceId
    });
    res.json(report);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
