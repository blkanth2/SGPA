require('dotenv').config();
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');

const authRoutes = require('./routes/auth.routes');
const profileRoutes = require('./routes/profile.routes');
const regulationRoutes = require('./routes/regulation.routes');
const semesterRoutes = require('./routes/semester.routes');
const gradecardRoutes = require('./routes/gradecard.routes');
const adminRoutes = require('./routes/admin.routes');
const calculatorRoutes = require('./routes/calculator.routes');

const app = express();

app.set('trust proxy', 1); // needed on Render/Railway/behind a reverse proxy for correct req.ip + secure cookies

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // allow photo/PDF fetches from the frontend origin
  })
);

const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      // Allow non-browser tools (curl, health checks) with no Origin header.
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// Generic API rate limit as defense-in-depth (login route has its own stricter limiter).
app.use(
  '/api/',
  rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

// Static serving of uploaded profile photos
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')));

app.get('/api/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));

app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/regulations', regulationRoutes);
app.use('/api/semesters', semesterRoutes);
app.use('/api/gradecards', gradecardRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/calculate', calculatorRoutes);

app.use((req, res) => res.status(404).json({ error: 'Not found.' }));

// Central error handler
app.use((err, req, res, next) => {
  console.error(err);
  if (err.message && err.message.includes('Only JPEG')) {
    return res.status(400).json({ error: err.message });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request payload too large.' });
  }
  res.status(500).json({ error: 'Something went wrong on our end. Please try again.' });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`🎓 JNTU SGPA/CGPA Calculator API running on port ${PORT}`);
});

module.exports = app;
