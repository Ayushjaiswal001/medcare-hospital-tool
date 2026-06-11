const express = require('express');
const router = express.Router();
const db = require('../db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { z } = require('zod');

// Appointment Input Validation Schema
const appointmentSchema = z.object({
    patient_id: z.number(),
    doctor_id: z.number(),
    appointment_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Date must be YYYY-MM-DD." }),
    start_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, { message: "Start time must be HH:MM." }),
    end_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, { message: "End time must be HH:MM." }),
    notes: z.string().optional()
});

// GET /appointments (List all appointments with patient and doctor details)
router.get('/', authenticateToken, authorizeRoles('Admin', 'Doctor', 'Receptionist'), async (req, res) => {
    try {
        const queryText = `
            SELECT a.*, 
                   CONCAT(p.first_name, ' ', p.last_name) AS patient_name,
                   CONCAT(d.first_name, ' ', d.last_name) AS doctor_name,
                   d.specialization AS doctor_specialization
            FROM appointments a
            INNER JOIN patients p ON a.patient_id = p.patient_id
            INNER JOIN doctors d ON a.doctor_id = d.doctor_id
            ORDER BY a.appointment_date DESC, a.start_time DESC
        `;
        const result = await db.query(queryText);
        res.json(result.rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to retrieve appointments.' });
    }
});

// POST /appointments (Book appointment with conflict checking)
router.post('/', authenticateToken, authorizeRoles('Admin', 'Receptionist'), async (req, res) => {
    try {
        const validation = appointmentSchema.safeParse(req.body);
        if (!validation.success) {
            return res.status(400).json({ error: 'Validation failed', details: validation.error.format() });
        }

        const { patient_id, doctor_id, appointment_date, start_time, end_time, notes } = validation.data;

        // 1. Fetch Doctor details to verify shift timings and active status
        const docResult = await db.query('SELECT * FROM doctors WHERE doctor_id = $1', [doctor_id]);
        const doctor = docResult.rows[0];

        if (!doctor) {
            return res.status(404).json({ error: 'Doctor not found.' });
        }

        if (doctor.status !== 'Active') {
            return res.status(400).json({ error: 'Selected doctor is currently inactive.' });
        }

        // Validate shift timings (convert to HH:MM format for simple comparison)
        const formatTime = (t) => t.substring(0, 5);
        const shiftS = formatTime(doctor.shift_start);
        const shiftE = formatTime(doctor.shift_end);
        const appS = formatTime(start_time);
        const appE = formatTime(end_time);

        if (appS < shiftS || appE > shiftE || appS >= appE) {
            return res.status(400).json({ 
                error: `Appointment time (${appS} - ${appE}) falls outside the doctor's shift hours (${shiftS} - ${shiftE}).` 
            });
        }

        // 2. Check for overlapping appointments (Active overlap check)
        // If an existing appointment overlaps with the requested slot, block it.
        const overlapQuery = `
            SELECT * FROM appointments 
            WHERE doctor_id = $1 
              AND appointment_date = $2 
              AND status != 'Cancelled'
              AND (
                (start_time <= $3 AND end_time > $3) OR
                (start_time < $4 AND end_time >= $4) OR
                (start_time >= $3 AND end_time <= $4)
              )
        `;
        const overlapCheck = await db.query(overlapQuery, [doctor_id, appointment_date, start_time, end_time]);
        
        if (overlapCheck.rows.length > 0) {
            return res.status(409).json({ 
                error: 'Conflict detected: The selected doctor is already booked or has an overlapping appointment during this time slot.' 
            });
        }

        // 3. Insert appointment (PostgreSQL unique composite index will also raise 23505 code if race condition occurs)
        const result = await db.query(
            `INSERT INTO appointments (patient_id, doctor_id, appointment_date, start_time, end_time, notes) 
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
            [patient_id, doctor_id, appointment_date, start_time, end_time, notes || '']
        );

        res.status(201).json(result.rows[0]);
    } catch (err) {
        console.error(err);
        // Handle database unique constraint violation (code 23505 in PostgreSQL)
        if (err.code === '23505' || err.message.includes('unique constraint') || err.message.includes('double-booking')) {
            return res.status(409).json({ error: 'Conflict: Doctor already has an appointment booked at this exact start time.' });
        }
        res.status(500).json({ error: 'Failed to book appointment.' });
    }
});

// PATCH /appointments/:id/status (Complete or Cancel appointment)
router.patch('/:id/status', authenticateToken, authorizeRoles('Admin', 'Receptionist', 'Doctor'), async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        const { status } = req.body;

        if (!['Scheduled', 'Completed', 'Cancelled'].includes(status)) {
            return res.status(400).json({ error: 'Invalid status. Must be Scheduled, Completed, or Cancelled.' });
        }

        const result = await db.query(
            'UPDATE appointments SET status = $1 WHERE appointment_id = $2 RETURNING *',
            [status, id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Appointment not found.' });
        }

        res.json(result.rows[0]);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to update appointment status.' });
    }
});

module.exports = router;
