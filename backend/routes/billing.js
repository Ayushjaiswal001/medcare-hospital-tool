const express = require('express');
const router = express.Router();
const db = require('../db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { z } = require('zod');

// Billing Input Validation Schema
const billSchema = z.object({
    patient_id: z.number(),
    appointment_id: z.number().nullable().optional(),
    room_id: z.number().nullable().optional(),
    total_amount: z.number().nonnegative(),
    discount: z.number().min(0).max(100).optional().default(0),
    tax_rate: z.number().min(0).max(100).optional().default(0),
    payment_method: z.enum(['Cash', 'Card', 'UPI', 'Online']),
    status: z.enum(['Pending', 'Paid', 'Cancelled']).optional().default('Pending'),
    bill_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Date must be YYYY-MM-DD." })
});

// GET /billing (List all invoices)
router.get('/', authenticateToken, authorizeRoles('Admin', 'Receptionist'), async (req, res) => {
    try {
        const queryText = `
            SELECT b.*, 
                   CONCAT(p.first_name, ' ', p.last_name) AS patient_name,
                   r.room_number
            FROM billing b
            INNER JOIN patients p ON b.patient_id = p.patient_id
            LEFT JOIN rooms r ON b.room_id = r.room_id
            ORDER BY b.bill_date DESC, b.bill_id DESC
        `;
        const result = await db.query(queryText);
        res.json(result.rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to retrieve billing records.' });
    }
});

// POST /billing (Generate Invoice)
router.post('/', authenticateToken, authorizeRoles('Admin', 'Receptionist'), async (req, res) => {
    try {
        const validation = billSchema.safeParse(req.body);
        if (!validation.success) {
            return res.status(400).json({ error: 'Validation failed', details: validation.error.format() });
        }

        const { patient_id, appointment_id, room_id, total_amount, discount, tax_rate, payment_method, status, bill_date } = validation.data;

        // Verify patient exists
        const checkPatient = await db.query('SELECT * FROM patients WHERE patient_id = $1', [patient_id]);
        if (checkPatient.rows.length === 0) {
            return res.status(404).json({ error: 'Patient not found.' });
        }

        // Insert bill. final_amount is a stored generated column in PostgreSQL and is returned automatically.
        const queryText = `
            INSERT INTO billing (patient_id, appointment_id, room_id, total_amount, discount, tax_rate, payment_method, status, bill_date) 
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *
        `;
        const result = await db.query(queryText, [
            patient_id, 
            appointment_id || null, 
            room_id || null, 
            total_amount, 
            discount, 
            tax_rate, 
            payment_method, 
            status, 
            bill_date
        ]);

        res.status(201).json(result.rows[0]);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to generate billing invoice.' });
    }
});

// PATCH /billing/:id/status (Mark as paid/cancelled)
router.patch('/:id/status', authenticateToken, authorizeRoles('Admin', 'Receptionist'), async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        const { status } = req.body;

        if (!['Pending', 'Paid', 'Cancelled'].includes(status)) {
            return res.status(400).json({ error: 'Invalid billing status. Must be Pending, Paid, or Cancelled.' });
        }

        const result = await db.query(
            'UPDATE billing SET status = $1 WHERE bill_id = $2 RETURNING *',
            [status, id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Billing record not found.' });
        }

        res.json(result.rows[0]);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to update billing invoice.' });
    }
});

// GET /billing/stats (Aggregate metrics for dashboard cards)
router.get('/stats', authenticateToken, authorizeRoles('Admin', 'Doctor', 'Receptionist'), async (req, res) => {
    try {
        // Aggregate values:
        // 1. Total Patients Admitted
        const patientsRes = await db.query('SELECT COUNT(*) AS count FROM patients');
        const totalPatients = parseInt(patientsRes.rows[0].count);

        // 2. Active occupancy count
        const occupancyRes = await db.query("SELECT COUNT(*) AS count FROM rooms WHERE status = 'Occupied'");
        const occupiedRooms = parseInt(occupancyRes.rows[0].count);

        // 3. Today's appointments count
        const appRes = await db.query("SELECT COUNT(*) AS count FROM appointments WHERE appointment_date = CURRENT_DATE AND status != 'Cancelled'");
        const todayAppointments = parseInt(appRes.rows[0].count);

        // 4. Paid invoice revenue sum
        const revRes = await db.query("SELECT COALESCE(SUM(final_amount), 0) AS revenue FROM billing WHERE status = 'Paid'");
        const totalRevenue = parseFloat(revRes.rows[0].revenue);

        // 5. Room details breakdown
        const roomsRes = await db.query("SELECT room_type, COUNT(*) AS count FROM rooms GROUP BY room_type");
        
        // 6. Recent admissions list (joined with patient)
        const recentAdmissionsRes = await db.query(`
            SELECT r.room_number, r.room_type, CONCAT(p.first_name, ' ', p.last_name) as patient_name, p.dob, p.blood_group
            FROM rooms r
            INNER JOIN patients p ON r.patient_id = p.patient_id
            ORDER BY r.room_number ASC
        `);

        res.json({
            total_patients: totalPatients,
            occupied_rooms: occupiedRooms,
            today_appointments: todayAppointments,
            total_revenue: totalRevenue,
            rooms_breakdown: roomsRes.rows,
            recent_admissions: recentAdmissionsRes.rows
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to retrieve metrics.' });
    }
});

module.exports = router;
