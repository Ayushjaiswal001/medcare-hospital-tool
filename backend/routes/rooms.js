const express = require('express');
const router = express.Router();
const db = require('../db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { z } = require('zod');

// GET /rooms (List all rooms and active occupant names if occupied)
router.get('/', authenticateToken, authorizeRoles('Admin', 'Doctor', 'Receptionist'), async (req, res) => {
    try {
        const queryText = `
            SELECT r.*, 
                   CONCAT(p.first_name, ' ', p.last_name) AS patient_name
            FROM rooms r
            LEFT JOIN patients p ON r.patient_id = p.patient_id
            ORDER BY r.room_number ASC
        `;
        const result = await db.query(queryText);
        res.json(result.rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to retrieve rooms list.' });
    }
});

// PATCH /rooms/:id/occupant (Assign/discharge patient from room)
router.patch('/:id/occupant', authenticateToken, authorizeRoles('Admin', 'Receptionist'), async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        const { patient_id } = req.body; // Can be a number or null

        const targetPatientId = patient_id !== undefined ? patient_id : null;

        // Verify patient exists if we are assigning
        if (targetPatientId !== null) {
            const checkPatient = await db.query('SELECT * FROM patients WHERE patient_id = $1', [targetPatientId]);
            if (checkPatient.rows.length === 0) {
                return res.status(404).json({ error: 'Patient not found.' });
            }

            // Check if patient is already assigned to another room
            const checkAssignment = await db.query('SELECT * FROM rooms WHERE patient_id = $1 AND room_id != $2', [targetPatientId, id]);
            if (checkAssignment.rows.length > 0) {
                return res.status(400).json({ error: `Patient is already admitted in Room ${checkAssignment.rows[0].room_number}.` });
            }
        }

        // Update room. Changing patient_id triggers trg_room_auto_status BEFORE UPDATE in PostgreSQL!
        // It toggles room status between 'Occupied' and 'Available' automatically.
        const result = await db.query(
            'UPDATE rooms SET patient_id = $1 WHERE room_id = $2 RETURNING *',
            [targetPatientId, id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Room not found.' });
        }

        res.json({
            message: targetPatientId ? 'Patient admitted to room successfully.' : 'Patient discharged from room successfully.',
            room: result.rows[0]
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to update room occupancy.' });
    }
});

// PATCH /rooms/:id/maintenance (Toggle room maintenance status)
router.patch('/:id/maintenance', authenticateToken, authorizeRoles('Admin'), async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        const { status } = req.body; // 'Available' or 'Maintenance'

        if (!['Available', 'Maintenance'].includes(status)) {
            return res.status(400).json({ error: 'Invalid status for maintenance toggle. Must be Available or Maintenance.' });
        }

        // Verify the room is not occupied
        const checkRoom = await db.query('SELECT * FROM rooms WHERE room_id = $1', [id]);
        if (checkRoom.rows.length === 0) {
            return res.status(404).json({ error: 'Room not found.' });
        }

        if (checkRoom.rows[0].patient_id !== null) {
            return res.status(400).json({ error: 'Cannot set occupied room to maintenance.' });
        }

        const result = await db.query(
            'UPDATE rooms SET status = $1 WHERE room_id = $2 RETURNING *',
            [status, id]
        );

        res.json(result.rows[0]);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to update room maintenance status.' });
    }
});

module.exports = router;
