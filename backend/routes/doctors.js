const express = require('express');
const router = express.Router();
const db = require('../db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { z } = require('zod');

// Doctor Input Validation Schema
const doctorSchema = z.object({
    first_name: z.string().min(2).max(50),
    last_name: z.string().min(2).max(50),
    specialization: z.string().min(2).max(100),
    license_number: z.string().min(3).max(50),
    shift_start: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, { message: "Shift start must be a valid time format (HH:MM or HH:MM:SS)." }),
    shift_end: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, { message: "Shift end must be a valid time format." })
});

// GET /doctors (List all doctors)
router.get('/', authenticateToken, authorizeRoles('Admin', 'Doctor', 'Receptionist'), async (req, res) => {
    try {
        const result = await db.query('SELECT * FROM doctors ORDER BY doctor_id DESC');
        res.json(result.rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to retrieve doctors list.' });
    }
});

// POST /doctors (Create doctor - Admin only)
router.post('/', authenticateToken, authorizeRoles('Admin'), async (req, res) => {
    try {
        const validation = doctorSchema.safeParse(req.body);
        if (!validation.success) {
            return res.status(400).json({ error: 'Validation failed', details: validation.error.format() });
        }

        const { first_name, last_name, specialization, license_number, shift_start, shift_end } = validation.data;

        // Check unique license number
        const checkLicense = await db.query('SELECT * FROM doctors WHERE license_number = $1', [license_number]);
        if (checkLicense.rows.length > 0) {
            return res.status(409).json({ error: 'A doctor with this license number already exists.' });
        }

        const result = await db.query(
            `INSERT INTO doctors (first_name, last_name, specialization, license_number, shift_start, shift_end) 
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
            [first_name, last_name, specialization, license_number, shift_start, shift_end]
        );

        res.status(201).json(result.rows[0]);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to create doctor profile.' });
    }
});

module.exports = router;
