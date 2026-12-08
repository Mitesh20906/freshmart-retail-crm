const express = require('express');
const prisma = require('../config/prisma');
const publicRoutes = require('./public.routes');
const authRoutes = require('./auth.routes');
const userRoutes = require('./user.routes');
const leadRoutes = require('./lead.routes');
const notificationRoutes = require('./notification.routes');

const router = express.Router();

// Phase 1 health check endpoint (preserved)
router.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Retail CRM backend is healthy',
    data: {
      status: 'ok',
      service: 'retail-crm-backend',
      environment: process.env.NODE_ENV || 'development',
      timestamp: new Date().toISOString(),
    },
  });
});

// Phase 2 database connectivity health check endpoint (preserved)
router.get('/health/db', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.status(200).json({
      success: true,
      message: 'Database connection is healthy',
      data: {
        status: 'ok',
        database: 'connected',
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    res.status(503).json({
      success: false,
      message: 'Database connection is unavailable',
      data: {
        status: 'error',
        database: 'disconnected',
        timestamp: new Date().toISOString(),
      },
    });
  }
});

// Phase 3 authentication & staff management routes
router.use('/auth', authRoutes);
router.use('/users', userRoutes);

// Phase 4 public enquiry & lead management routes
router.use('/public', publicRoutes);
router.use('/leads', leadRoutes);
router.use('/notifications', notificationRoutes);

module.exports = router;
