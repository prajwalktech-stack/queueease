const express = require('express');
const {
  listServicesWithSummary,
  getDisplaySnapshot
} = require('../services/tokenService');

const router = express.Router();

router.get('/services', async (req, res, next) => {
  try {
    const services = await listServicesWithSummary();
    res.json({ services });
  } catch (err) {
    next(err);
  }
});

router.get('/display', async (req, res, next) => {
  try {
    const snapshot = await getDisplaySnapshot(req.query.serviceId);
    res.json(snapshot);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
