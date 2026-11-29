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
const notesRoutes = require('./routes/notes.routes');

const app = express();

// Needed on Render / Railway / Vercel / behind a reverse proxy for correct
// req.ip and secure-cookie detection.
app.set('trust proxy', 1);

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

// Generic API rate limit as defense-in-depth (login/reset routes have their own stricter limiters).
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
// NOTE: On Vercel serverless this won't persist between requests because the
// filesystem is read-only. For production, store uploads in an external service
// (e.g. Cloudinary, S3, Supabase Storage). For self-hosted / local dev this works fine.
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')));

app.get('/api/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));

app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/regulations', regulationRoutes);
app.use('/api/semesters', semesterRoutes);
app.use('/api/gradecards', gradecardRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/calculate', calculatorRoutes);
app.use('/api/notes', notesRoutes);

// In monorepo / local dev you can still serve the built frontend from the
// backend by running `npm run build` in the frontend first. When deployed as
// separate Vercel projects this block is never reached (Vercel routes /api/*
// to the backend project and everything else to the frontend project).
const IS_VERCEL = !!process.env.VERCEL;
if (!IS_VERCEL) {
  const frontendDist = path.join(__dirname, '..', '..', 'frontend', 'dist');
  const fs = require('fs');
  if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.use((req, res) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
        return res.status(404).json({ error: 'Not found.' });
      }
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  } else {
    app.use((req, res) => {
      if (!req.path.startsWith('/api/') && !req.path.startsWith('/uploads/')) {
        return res.status(404).json({
          error: 'Frontend not built. Run `npm run build` in the frontend folder first.',
        });
      }
      res.status(404).json({ error: 'Not found.' });
    });
  }
} else {
  // On Vercel: return 404 for any non-API path so the frontend project handles it.
  app.use((req, res) => {
    res.status(404).json({ error: 'Not found.' });
  });
}

// Central error handler
app.use((err, req, res, next) => {
  console.error(err);
  if (err.message && err.message.includes('Only JPEG')) {
    return res.status(400).json({ error: err.message });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request payload too large.' });
  }
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'Notes files must be 20 MB or smaller.' });
  }
  if (err.statusCode && err.statusCode >= 400 && err.statusCode < 500) {
    return res.status(err.statusCode).json({ error: err.message });
  }
  res.status(500).json({ error: 'Something went wrong on our end. Please try again.' });
});

// Start the server only when run directly (not imported by Vercel's serverless wrapper).
if (require.main === module) {
  const PORT = process.env.PORT || 4000;
  app.listen(PORT, () => {
    console.log(`🎓 JNTU SGPA/CGPA Calculator API running on port ${PORT}`);
  });
}

module.exports = app;
