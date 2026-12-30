/**
 * EliteX Backend Entry Point
 *
 * Single integrated Express server backed by MongoDB Atlas and Mongoose (MVC).
 * In production / Docker, also serves the compiled React/Vite frontend bundle.
 */

const fs = require('fs');
const path = require('path');
const express = require('express');
const dotenv = require('dotenv');
const cors = require('cors');
const mongoose = require('mongoose');

const connectDB = require('./config/db');
const seedDatabase = require('./config/seedDatabase');
const loggerMiddleware = require('./middleware/loggerMiddleware');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');

const authRoutes = require('./routes/authRoutes');
const foodRoutes = require('./routes/foodRoutes');
const groceryRoutes = require('./routes/groceryRoutes');
const orderRoutes = require('./routes/orderRoutes');
const rideRoutes = require('./routes/rideRoutes');
const sosRoutes = require('./routes/sosRoutes');
const chatRoutes = require('./routes/chatRoutes');
const vendorRoutes = require('./routes/vendorRoutes');
const adminRoutes = require('./routes/adminRoutes');

// Load environment variables from .env in local development (Render/Docker injects env vars directly)
dotenv.config();

const app = express();

// Trust reverse proxy headers (e.g. Render HTTPS load balancer)
app.set('trust proxy', 1);

// Configure CORS for local development, explicit CLIENT_URL origins, and same-origin production requests
const configuredOrigins = [
  ...(process.env.CLIENT_URL || '').split(','),
  process.env.RENDER_EXTERNAL_URL || '',
]
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors((req, callback) => {
    const requestOrigin = req.header('Origin');

    // Non-browser clients / same-origin navigation requests without Origin header
    if (!requestOrigin) {
      return callback(null, { origin: true, credentials: true });
    }

    // Explicitly allowed origins from CLIENT_URL or RENDER_EXTERNAL_URL
    if (configuredOrigins.includes(requestOrigin)) {
      return callback(null, { origin: true, credentials: true });
    }

    // Allow same-origin browser API calls when frontend & backend are served from the same container
    const hostHeader = req.get('x-forwarded-host') || req.get('host');
    const protoHeader = (req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim();
    if (hostHeader && (requestOrigin === `${protoHeader}://${hostHeader}` || requestOrigin === `http://${hostHeader}` || requestOrigin === `https://${hostHeader}`)) {
      return callback(null, { origin: true, credentials: true });
    }

    // Allow local Vite / dev servers during non-production development
    if (
      process.env.NODE_ENV !== 'production' &&
      /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(requestOrigin)
    ) {
      return callback(null, { origin: true, credentials: true });
    }

    if (configuredOrigins.length === 0 && process.env.NODE_ENV !== 'production') {
      return callback(null, { origin: true, credentials: true });
    }

    return callback(new Error(`CORS blocked for origin: ${requestOrigin}`));
  })
);

app.use(express.json());
app.use(loggerMiddleware);

// Unified health check handler for Render (/healthz) and API monitoring (/api/health)
const handleHealthCheck = (req, res) => {
  const isDbConnected = mongoose.connection.readyState === 1;

  res.status(isDbConnected ? 200 : 503).json({
    success: isDbConnected,
    status: isDbConnected ? 'ok' : 'degraded',
    message: 'EliteX backend server is running',
    database: isDbConnected ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString(),
  });
};

app.get('/healthz', handleHealthCheck);
app.get('/api/health', handleHealthCheck);

// Mount EliteX API routes BEFORE static frontend and SPA fallback
app.use('/api/auth', authRoutes);
app.use('/api/foods', foodRoutes);
app.use('/api/groceries', groceryRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/rides', rideRoutes);
app.use('/api/sos', sosRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/vendor', vendorRoutes);
app.use('/api/admin', adminRoutes);

// Ensure unknown /api/* endpoints always return JSON 404 instead of index.html
app.use('/api', notFound);

// Locate compiled React/Vite frontend build (Docker copies it to ./public; local build lives at ../dist)
const dockerBuildDir = path.join(__dirname, 'public');
const localDistDir = path.join(__dirname, '..', 'dist');
const frontendBuildDir = fs.existsSync(path.join(dockerBuildDir, 'index.html'))
  ? dockerBuildDir
  : fs.existsSync(path.join(localDistDir, 'index.html'))
    ? localDistDir
    : null;

if (frontendBuildDir) {
  app.use(express.static(frontendBuildDir));

  // React Router SPA fallback for GET routes like /login, /admin/login, /vendor/login, /orders, etc.
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      return res.sendFile(path.join(frontendBuildDir, 'index.html'));
    }
    return next();
  });
}

// 404 (when no frontend build is present) and centralized JSON error handlers
app.use(notFound);
app.use(errorHandler);

const PORT = Number(process.env.PORT) || 5000;
const HOST = '0.0.0.0';

/**
 * Connect to MongoDB Atlas, seed initial catalog/demo data if empty,
 * then start the Express server bound to 0.0.0.0 on process.env.PORT.
 */
const startServer = async () => {
  try {
    await connectDB();
    await seedDatabase();

    app.listen(PORT, HOST, () => {
      console.log(`EliteX server running on http://${HOST}:${PORT}`);
    });
  } catch (error) {
    console.error(`Server failed to start: ${error.message}`);
    process.exit(1);
  }
};

startServer();
