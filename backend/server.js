const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
require('dotenv').config();

const authRoutes = require('./routes/auth');
const patientRoutes = require('./routes/patients');
const doctorRoutes = require('./routes/doctors');
const appointmentRoutes = require('./routes/appointments');
const roomRoutes = require('./routes/rooms');
const billingRoutes = require('./routes/billing');

const app = express();
const PORT = process.env.PORT || 5000;

// Security Middleware (Helmet configures various HTTP headers)
app.use(helmet());

// CORS configuration (allow credentials & local vite server)
app.use(cors({
    origin: '*', // Allow all origins for testing simplicity, can restrict to localhost:5173
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));

// Body parser
app.use(express.json());

// Rate Limiter for Login route (prevents brute-force)
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // limit each IP to 100 requests per windowMs
    message: { error: 'Too many login attempts from this IP, please try again after 15 minutes.' }
});

app.use('/api/auth/login', loginLimiter);

// Bind Route Handlers
app.use('/api/auth', authRoutes);
app.use('/api/patients', patientRoutes);
app.use('/api/doctors', doctorRoutes);
app.use('/api/appointments', appointmentRoutes);
app.use('/api/rooms', roomRoutes);
app.use('/api/billing', billingRoutes);

// Health check endpoint
app.get('/health', (req, res) => {
    const db = require('./db');
    res.json({
        status: 'OK',
        uptime: process.uptime(),
        database: db.isMockMode() ? 'In-Memory Mock' : 'PostgreSQL'
    });
});

// Start Express Server
app.listen(PORT, () => {
    console.log(`===================================================`);
    console.log(`🏥 MedCare Server is running on port: ${PORT}`);
    console.log(`🏥 Health check: http://localhost:${PORT}/health`);
    console.log(`===================================================`);
});
