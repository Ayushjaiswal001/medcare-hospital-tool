const express = require('express');
const router = express.Router();
const db = require('../db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { z } = require('zod');

// Patient Input Validation Schema
const patientSchema = z.object({
    first_name: z.string().min(2).max(50),
    last_name: z.string().min(2).max(50),
    dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Date of birth must be in YYYY-MM-DD format." }),
    gender: z.string().min(3).max(15),
    phone: z.string().min(10).max(15),
    blood_group: z.string().min(1).max(5),
    emergency_contact: z.string().min(10).max(15)
});

// GET /patients (List all patients)
router.get('/', authenticateToken, authorizeRoles('Admin', 'Doctor', 'Receptionist'), async (req, res) => {
    try {
        const result = await db.query('SELECT * FROM patients ORDER BY patient_id DESC');
        res.json(result.rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to retrieve patients.' });
    }
});

// POST /patients (Register patient)
router.post('/', authenticateToken, authorizeRoles('Admin', 'Receptionist'), async (req, res) => {
    try {
        const validation = patientSchema.safeParse(req.body);
        if (!validation.success) {
            return res.status(400).json({ error: 'Validation failed', details: validation.error.format() });
        }

        const { first_name, last_name, dob, gender, phone, blood_group, emergency_contact } = validation.data;

        const result = await db.query(
            `INSERT INTO patients (first_name, last_name, dob, gender, phone, blood_group, emergency_contact) 
             VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
            [first_name, last_name, dob, gender, phone, blood_group, emergency_contact]
        );

        res.status(201).json(result.rows[0]);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to register patient.' });
    }
});

// DELETE /patients/:id (Remove patient)
router.delete('/:id', authenticateToken, authorizeRoles('Admin'), async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        const result = await db.query('DELETE FROM patients WHERE patient_id = $1', [id]);
        
        if (result.rowCount === 0) {
            return res.status(404).json({ error: 'Patient not found.' });
        }

        res.json({ message: 'Patient and all clinical history deleted successfully.' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to delete patient.' });
    }
});

module.exports = router;
