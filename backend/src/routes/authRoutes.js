const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const db = require('../config/db');
const env = require('../config/env');
const { requireAuth } = require('../middleware/auth');
const { validateEmail, validatePassword } = require('../utils/validators');

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please wait 15 minutes and try again.' }
});

router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const email = validateEmail(req.body?.email);
    const password = validatePassword(req.body?.password);

    const result = await db.query(
      `SELECT id, full_name, email, password_hash, role, service_id
       FROM staff_users
       WHERE email = $1`,
      [email]
    );

    if (result.rowCount === 0) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = result.rows[0];
    const passwordMatches = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatches) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const payload = {
      sub: Number(user.id),
      email: user.email,
      fullName: user.full_name,
      role: user.role,
      serviceId: user.service_id ? Number(user.service_id) : null
    };

    const token = jwt.sign(payload, env.jwtSecret, { expiresIn: env.jwtExpiresIn });

    return res.json({
      token,
      user: {
        id: payload.sub,
        fullName: payload.fullName,
        email: payload.email,
        role: payload.role,
        serviceId: payload.serviceId
      }
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

module.exports = router;
