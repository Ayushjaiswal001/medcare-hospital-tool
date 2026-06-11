const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { authenticateToken, authorizeRoles, JWT_SECRET } = require('../middleware/auth');
const { z } = require('zod');

// Login Input Validation Schema
const loginSchema = z.object({
    email: z.string().email(),
    password: z.string().min(4)
});

// Register Input Validation Schema
const registerSchema = z.object({
    email: z.string().email(),
    password: z.string().min(4),
    role: z.enum(['Admin', 'Doctor', 'Receptionist']),
    linked_id: z.number().nullable().optional()
});

// POST /login
router.post('/login', async (req, res) => {
    try {
        const validation = loginSchema.safeParse(req.body);
        if (!validation.success) {
            return res.status(400).json({ error: 'Invalid inputs', details: validation.error.format() });
        }

        const { email, password } = validation.data;

        // Query database
        const result = await db.query('SELECT * FROM users WHERE email = $1', [email]);
        const user = result.rows[0];

        if (!user || !user.is_active) {
            return res.status(401).json({ error: 'Invalid credentials or inactive user.' });
        }

        // Verify password
        const isMatch = await bcrypt.compare(password, user.password_hash);
        if (!isMatch) {
            return res.status(401).json({ error: 'Invalid credentials.' });
        }

        // Generate JWT Token (valid for 24 hours for convenience, or 15 mins with refresh logic)
        const token = jwt.sign(
            { user_id: user.user_id, email: user.email, role: user.role },
            JWT_SECRET,
            { expiresIn: '24h' }
        );

        res.json({
            token,
            user: {
                user_id: user.user_id,
                email: user.email,
                role: user.role
            }
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// POST /register (Admin only)
router.post('/register', authenticateToken, authorizeRoles('Admin'), async (req, res) => {
    try {
        const validation = registerSchema.safeParse(req.body);
        if (!validation.success) {
            return res.status(400).json({ error: 'Validation failed', details: validation.error.format() });
        }

        const { email, password, role, linked_id } = validation.data;

        // Check if user exists
        const checkUser = await db.query('SELECT * FROM users WHERE email = $1', [email]);
        if (checkUser.rows.length > 0) {
            return res.status(409).json({ error: 'A user with this email already exists.' });
        }

        // Hash Password
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(password, salt);

        // Insert new user
        const result = await db.query(
            'INSERT INTO users (email, password_hash, role, linked_id) VALUES ($1, $2, $3, $4) RETURNING user_id, email, role',
            [email, passwordHash, role, linked_id || null]
        );

        res.status(201).json({
            message: 'User registered successfully.',
            user: result.rows[0]
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// GET /me
router.get('/me', authenticateToken, (req, res) => {
    res.json({ user: req.user });
});

module.exports = router;
