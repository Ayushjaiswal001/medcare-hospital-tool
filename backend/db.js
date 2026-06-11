const { Pool } = require('pg');
require('dotenv').config();

// PostgreSQL database connection pool
const isProduction = process.env.NODE_ENV === 'production';

let pool;
let isMockMode = false;

// Mock database storage for in-memory fallback
const mockDb = {
    users: [
        { user_id: 1, email: 'admin@medcare.com', password_hash: '$2b$10$U9v3e.nN5N9zD/65fW9vKe9Dk/nL17/wJpxg/hP24bF5m798ZqI6W', role: 'Admin', is_active: true },
        { user_id: 2, email: 'doctor@medcare.com', password_hash: '$2b$10$U9v3e.nN5N9zD/65fW9vKe9Dk/nL17/wJpxg/hP24bF5m798ZqI6W', role: 'Doctor', is_active: true },
        { user_id: 3, email: 'receptionist@medcare.com', password_hash: '$2b$10$U9v3e.nN5N9zD/65fW9vKe9Dk/nL17/wJpxg/hP24bF5m798ZqI6W', role: 'Receptionist', is_active: true }
    ],
    doctors: [
        { doctor_id: 1, first_name: 'Nagendra', last_name: 'Kumar', specialization: 'Cardiology', license_number: 'LIC-100239', shift_start: '09:00:00', shift_end: '17:00:00', status: 'Active' },
        { doctor_id: 2, first_name: 'Anitha', last_name: 'T N', specialization: 'Neurology', license_number: 'LIC-998822', shift_start: '10:00:00', shift_end: '18:00:00', status: 'Active' }
    ],
    patients: [
        { patient_id: 1, first_name: 'Ayush', last_name: 'Kumar', dob: '2004-05-15', gender: 'Male', phone: '9880011223', blood_group: 'A+', emergency_contact: '9880011224', created_at: new Date(), updated_at: new Date() },
        { patient_id: 2, first_name: 'Ayush', last_name: 'Jaiswal', dob: '2005-02-20', gender: 'Male', phone: '9770011223', blood_group: 'O+', emergency_contact: '9770011224', created_at: new Date(), updated_at: new Date() }
    ],
    rooms: [
        { room_id: 1, room_number: '101-A', room_type: 'General Ward', floor: 1, status: 'Available', daily_rate: 800.00, patient_id: null },
        { room_id: 2, room_number: '102-B', room_type: 'Semi-Private', floor: 1, status: 'Available', daily_rate: 1500.00, patient_id: null },
        { room_id: 3, room_number: '201-P', room_type: 'Private Suite', floor: 2, status: 'Available', daily_rate: 3500.00, patient_id: null },
        { room_id: 4, room_number: '301-I', room_type: 'ICU', floor: 3, status: 'Available', daily_rate: 8000.00, patient_id: null }
    ],
    appointments: [],
    billing: []
};

// Auto-increment counters
const counters = {
    users: 4,
    doctors: 3,
    patients: 3,
    rooms: 5,
    appointments: 1,
    billing: 1
};

if (process.env.DATABASE_URL || process.env.DB_HOST) {
    try {
        const config = process.env.DATABASE_URL 
            ? { connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } }
            : {
                host: process.env.DB_HOST,
                port: process.env.DB_PORT || 5432,
                user: process.env.DB_USER,
                password: process.env.DB_PASSWORD,
                database: process.env.DB_NAME
              };
              
        pool = new Pool(config);
        
        // Test database connection
        pool.query('SELECT NOW()', (err, res) => {
            if (err) {
                console.warn('⚠️ PostgreSQL connection failed. Falling back to In-Memory Mock Database mode.');
                isMockMode = true;
            } else {
                console.log('⚡ Connected to PostgreSQL successfully.');
            }
        });
    } catch (e) {
        console.warn('⚠️ Failed to initialize PostgreSQL Pool. Falling back to In-Memory Mock Database mode.');
        isMockMode = true;
    }
} else {
    console.log('ℹ️ No DB credentials provided in .env. Running in In-Memory Mock Database mode.');
    isMockMode = true;
}

// Unified query function that switches between PostgreSQL and Mock database
const query = async (text, params) => {
    if (!isMockMode && pool) {
        return pool.query(text, params);
    }
    
    // MOCK DATABASE ENGINE IMPLEMENTATION
    // Simulates SQL queries in memory for fast local testing and backup
    const lowerText = text.toLowerCase().trim();
    
    // 1. SELECT * FROM users WHERE email = $1
    if (lowerText.includes('select') && lowerText.includes('users') && lowerText.includes('email =')) {
        const email = params[0];
        const user = mockDb.users.find(u => u.email === email);
        return { rows: user ? [user] : [] };
    }
    
    // 2. SELECT * FROM patients
    if (lowerText.includes('select') && lowerText.includes('patients') && !lowerText.includes('where')) {
        return { rows: mockDb.patients };
    }

    // 3. SELECT * FROM doctors
    if (lowerText.includes('select') && lowerText.includes('doctors') && !lowerText.includes('where')) {
        return { rows: mockDb.doctors };
    }

    // 4. SELECT * FROM rooms
    if (lowerText.includes('select') && lowerText.includes('rooms') && !lowerText.includes('where')) {
        return { rows: mockDb.rooms };
    }

    // 5. SELECT * FROM appointments
    if (lowerText.includes('select') && lowerText.includes('appointments') && !lowerText.includes('where')) {
        // Mock join: attach patient name and doctor name
        const rows = mockDb.appointments.map(a => {
            const patient = mockDb.patients.find(p => p.patient_id === a.patient_id);
            const doctor = mockDb.doctors.find(d => d.doctor_id === a.doctor_id);
            return {
                ...a,
                patient_name: patient ? `${patient.first_name} ${patient.last_name}` : 'Unknown',
                doctor_name: doctor ? `${doctor.first_name} ${doctor.last_name}` : 'Unknown'
            };
        });
        return { rows };
    }

    // 6. SELECT * FROM billing
    if (lowerText.includes('select') && lowerText.includes('billing') && !lowerText.includes('where')) {
        const rows = mockDb.billing.map(b => {
            const patient = mockDb.patients.find(p => p.patient_id === b.patient_id);
            return {
                ...b,
                patient_name: patient ? `${patient.first_name} ${patient.last_name}` : 'Unknown'
            };
        });
        return { rows };
    }

    // 7. INSERT INTO patients
    if (lowerText.includes('insert into') && lowerText.includes('patients')) {
        const newPatient = {
            patient_id: counters.patients++,
            first_name: params[0],
            last_name: params[1],
            dob: params[2],
            gender: params[3],
            phone: params[4],
            blood_group: params[5],
            emergency_contact: params[6],
            created_at: new Date(),
            updated_at: new Date()
        };
        mockDb.patients.push(newPatient);
        return { rows: [newPatient] };
    }

    // 8. INSERT INTO doctors
    if (lowerText.includes('insert into') && lowerText.includes('doctors')) {
        const newDoctor = {
            doctor_id: counters.doctors++,
            first_name: params[0],
            last_name: params[1],
            specialization: params[2],
            license_number: params[3],
            shift_start: params[4],
            shift_end: params[5],
            status: 'Active'
        };
        mockDb.doctors.push(newDoctor);
        return { rows: [newDoctor] };
    }

    // 9. INSERT INTO appointments
    if (lowerText.includes('insert into') && lowerText.includes('appointments')) {
        const patientId = parseInt(params[0]);
        const doctorId = parseInt(params[1]);
        const appDate = params[2];
        const startTime = params[3];
        const endTime = params[4];
        const notes = params[5];

        // MOCK index: (doctor_id, appointment_date, start_time) unique index
        const conflict = mockDb.appointments.find(a => 
            a.doctor_id === doctorId && 
            a.appointment_date === appDate && 
            a.start_time === startTime &&
            a.status !== 'Cancelled'
        );

        if (conflict) {
            const error = new Error('duplicate key value violates unique constraint "idx_appointments_no_double_booking"');
            error.code = '23505';
            throw error;
        }

        const newApp = {
            appointment_id: counters.appointments++,
            patient_id: patientId,
            doctor_id: doctorId,
            appointment_date: appDate,
            start_time: startTime,
            end_time: endTime,
            status: 'Scheduled',
            notes: notes
        };
        mockDb.appointments.push(newApp);
        return { rows: [newApp] };
    }

    // 10. UPDATE rooms (Simulate trigger trg_room_auto_status)
    if (lowerText.includes('update') && lowerText.includes('rooms')) {
        let patientId = params[0]; // Set patient_id
        let roomId = params[1];     // Room ID
        const room = mockDb.rooms.find(r => r.room_id === roomId);
        if (room) {
            const oldPatientId = room.patient_id;
            room.patient_id = patientId;
            
            // Trigger logic: auto toggle status
            if (room.patient_id !== null) {
                room.status = 'Occupied';
            } else if (room.patient_id === null && oldPatientId !== null) {
                room.status = 'Available';
            }
            return { rows: [room] };
        }
    }

    // 11. INSERT INTO billing (Simulate Generated Column final_amount)
    if (lowerText.includes('insert into') && lowerText.includes('billing')) {
        const patientId = parseInt(params[0]);
        const app_id = params[1] ? parseInt(params[1]) : null;
        const room_id = params[2] ? parseInt(params[2]) : null;
        const total = parseFloat(params[3]);
        const discount = parseFloat(params[4] || 0);
        const tax = parseFloat(params[5] || 0);
        const method = params[6];
        const status = params[7] || 'Pending';
        const date = params[8];

        // Generated column math
        const final = total * (1.0 - discount / 100.0) * (1.0 + tax / 100.0);

        const newBill = {
            bill_id: counters.billing++,
            patient_id: patientId,
            appointment_id: app_id,
            room_id: room_id,
            total_amount: total,
            discount: discount,
            tax_rate: tax,
            final_amount: parseFloat(final.toFixed(2)),
            payment_method: method,
            status: status,
            bill_date: date
        };
        mockDb.billing.push(newBill);
        return { rows: [newBill] };
    }

    // 12. UPDATE appointments status
    if (lowerText.includes('update') && lowerText.includes('appointments') && lowerText.includes('status =')) {
        const status = params[0];
        const id = parseInt(params[1]);
        const app = mockDb.appointments.find(a => a.appointment_id === id);
        if (app) {
            app.status = status;
            return { rows: [app] };
        }
    }

    // 13. DELETE / details
    if (lowerText.includes('delete from') && lowerText.includes('patients')) {
        const id = parseInt(params[0]);
        mockDb.patients = mockDb.patients.filter(p => p.patient_id !== id);
        mockDb.appointments = mockDb.appointments.filter(a => a.patient_id !== id);
        mockDb.billing = mockDb.billing.filter(b => b.patient_id !== id);
        return { rowCount: 1 };
    }

    // 14. INSERT INTO users
    if (lowerText.includes('insert into') && lowerText.includes('users')) {
        const newUser = {
            user_id: counters.users++,
            email: params[0],
            password_hash: params[1],
            role: params[2],
            linked_id: params[3] || null,
            is_active: true,
            created_at: new Date()
        };
        mockDb.users.push(newUser);
        return { rows: [newUser] };
    }

    return { rows: [] };
};

module.exports = {
    query,
    isMockMode: () => isMockMode
};
