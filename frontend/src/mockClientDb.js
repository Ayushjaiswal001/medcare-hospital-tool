// Mock Client Database using LocalStorage for bulletproof offline execution
const defaultPatients = [
    { patient_id: 1, first_name: "Ayush", last_name: "Kumar", dob: "2004-05-15", gender: "Male", phone: "9880011223", blood_group: "A+", emergency_contact: "9880011224", created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
    { patient_id: 2, first_name: "Ayush", last_name: "Jaiswal", dob: "2005-02-20", gender: "Male", phone: "9770011223", blood_group: "O+", emergency_contact: "9770011224", created_at: new Date().toISOString(), updated_at: new Date().toISOString() }
];

const defaultDoctors = [
    { doctor_id: 1, first_name: "Nagendra", last_name: "Kumar", specialization: "Cardiology", license_number: "LIC-100239", shift_start: "09:00:00", shift_end: "17:00:00", status: "Active" },
    { doctor_id: 2, first_name: "Anitha", last_name: "T N", specialization: "Neurology", license_number: "LIC-998822", shift_start: "10:00:00", shift_end: "18:00:00", status: "Active" }
];

const defaultRooms = [
    { room_id: 1, room_number: "101-A", room_type: "General Ward", floor: 1, status: "Available", daily_rate: 800.00, patient_id: null },
    { room_id: 2, room_number: "102-B", room_type: "Semi-Private", floor: 1, status: "Available", daily_rate: 1500.00, patient_id: null },
    { room_id: 3, room_number: "201-P", room_type: "Private Suite", floor: 2, status: "Available", daily_rate: 3500.00, patient_id: null },
    { room_id: 4, room_number: "301-I", room_type: "ICU", floor: 3, status: "Available", daily_rate: 8000.00, patient_id: null }
];

const initStorage = () => {
    if (!localStorage.getItem('medcare_patients')) localStorage.setItem('medcare_patients', JSON.stringify(defaultPatients));
    if (!localStorage.getItem('medcare_doctors')) localStorage.setItem('medcare_doctors', JSON.stringify(defaultDoctors));
    if (!localStorage.getItem('medcare_rooms')) localStorage.setItem('medcare_rooms', JSON.stringify(defaultRooms));
    if (!localStorage.getItem('medcare_appointments')) localStorage.setItem('medcare_appointments', JSON.stringify([]));
    if (!localStorage.getItem('medcare_billing')) localStorage.setItem('medcare_billing', JSON.stringify([]));
};

export const getLocalData = (key) => {
    initStorage();
    return JSON.parse(localStorage.getItem(`medcare_${key}`));
};

export const saveLocalData = (key, data) => {
    localStorage.setItem(`medcare_${key}`, JSON.stringify(data));
};

export const localDb = {
    // Auth Login
    login: (email, password) => {
        if (email.includes('admin') && password === 'admin') {
            return { token: 'mock-jwt-token-admin', user: { email, role: 'Admin' } };
        } else if (email.includes('doctor') && password === 'admin') {
            return { token: 'mock-jwt-token-doctor', user: { email, role: 'Doctor' } };
        } else if (email.includes('receptionist') || password === 'admin') {
            return { token: 'mock-jwt-token-receptionist', user: { email, role: 'Receptionist' } };
        }
        throw new Error('Invalid credentials. Hint: use admin@medcare.com and password admin');
    },

    // Patients
    getPatients: () => getLocalData('patients'),
    addPatient: (patient) => {
        const patients = getLocalData('patients');
        const newPatient = {
            ...patient,
            patient_id: patients.length > 0 ? Math.max(...patients.map(p => p.patient_id)) + 1 : 1,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
        };
        patients.push(newPatient);
        saveLocalData('patients', patients);
        return newPatient;
    },
    deletePatient: (id) => {
        const patients = getLocalData('patients').filter(p => p.patient_id !== id);
        const appointments = getLocalData('appointments').filter(a => a.patient_id !== id);
        const billing = getLocalData('billing').filter(b => b.patient_id !== id);
        const rooms = getLocalData('rooms').map(r => r.patient_id === id ? { ...r, patient_id: null, status: 'Available' } : r);
        
        saveLocalData('patients', patients);
        saveLocalData('appointments', appointments);
        saveLocalData('billing', billing);
        saveLocalData('rooms', rooms);
        return true;
    },

    // Doctors
    getDoctors: () => getLocalData('doctors'),
    addDoctor: (doctor) => {
        const doctors = getLocalData('doctors');
        const newDoctor = {
            ...doctor,
            doctor_id: doctors.length > 0 ? Math.max(...doctors.map(d => d.doctor_id)) + 1 : 1,
            status: 'Active'
        };
        doctors.push(newDoctor);
        saveLocalData('doctors', doctors);
        return newDoctor;
    },

    // Rooms (Triggers Simulated here)
    getRooms: () => {
        const rooms = getLocalData('rooms');
        const patients = getLocalData('patients');
        return rooms.map(r => {
            const patient = patients.find(p => p.patient_id === r.patient_id);
            return {
                ...r,
                patient_name: patient ? `${patient.first_name} ${patient.last_name}` : null
            };
        });
    },
    updateRoomOccupant: (roomId, patientId) => {
        const rooms = getLocalData('rooms');
        const patients = getLocalData('patients');
        const room = rooms.find(r => r.room_id === roomId);
        
        if (!room) throw new Error('Room not found');

        if (patientId !== null) {
            const exists = patients.some(p => p.patient_id === patientId);
            if (!exists) throw new Error('Patient not found');

            const alreadyAdmitted = rooms.some(r => r.patient_id === patientId && r.room_id !== roomId);
            if (alreadyAdmitted) throw new Error('Patient is already admitted in another room');
            
            room.patient_id = patientId;
            room.status = 'Occupied'; // Simulated PostgreSQL DB Trigger trg_room_auto_status
        } else {
            room.patient_id = null;
            room.status = 'Available'; // Simulated PostgreSQL DB Trigger trg_room_auto_status
        }

        saveLocalData('rooms', rooms);
        return room;
    },
    updateRoomMaintenance: (roomId, status) => {
        const rooms = getLocalData('rooms');
        const room = rooms.find(r => r.room_id === roomId);
        if (!room) throw new Error('Room not found');
        if (room.patient_id !== null) throw new Error('Cannot set occupied room to maintenance');
        
        room.status = status;
        saveLocalData('rooms', rooms);
        return room;
    },

    // Appointments (Overlap Detection Simulated here)
    getAppointments: () => {
        const appointments = getLocalData('appointments');
        const patients = getLocalData('patients');
        const doctors = getLocalData('doctors');

        return appointments.map(a => {
            const patient = patients.find(p => p.patient_id === a.patient_id);
            const doctor = doctors.find(d => d.doctor_id === a.doctor_id);
            return {
                ...a,
                patient_name: patient ? `${patient.first_name} ${patient.last_name}` : 'Unknown',
                doctor_name: doctor ? `${doctor.first_name} ${doctor.last_name}` : 'Unknown',
                doctor_specialization: doctor ? doctor.specialization : ''
            };
        });
    },
    addAppointment: (app) => {
        const appointments = getLocalData('appointments');
        const doctors = getLocalData('doctors');
        
        const doctor = doctors.find(d => d.doctor_id === app.doctor_id);
        if (!doctor) throw new Error('Doctor not found');
        if (doctor.status !== 'Active') throw new Error('Doctor is inactive');

        // Verify shift hours
        const shiftS = doctor.shift_start.substring(0, 5);
        const shiftE = doctor.shift_end.substring(0, 5);
        const appS = app.start_time.substring(0, 5);
        const appE = app.end_time.substring(0, 5);

        if (appS < shiftS || appE > shiftE || appS >= appE) {
            throw new Error(`Appointment falls outside doctor shift hours (${shiftS} - ${shiftE})`);
        }

        // Overlap check
        const overlap = appointments.find(a => 
            a.doctor_id === app.doctor_id && 
            a.appointment_date === app.appointment_date && 
            a.status !== 'Cancelled' &&
            (
                (a.start_time <= app.start_time && a.end_time > app.start_time) ||
                (a.start_time < app.end_time && a.end_time >= app.end_time) ||
                (a.start_time >= app.start_time && a.end_time <= app.end_time)
            )
        );

        if (overlap) {
            throw new Error('Conflict: Doctor has an overlapping appointment during this time slot.');
        }

        const newApp = {
            ...app,
            appointment_id: appointments.length > 0 ? Math.max(...appointments.map(a => a.appointment_id)) + 1 : 1,
            status: 'Scheduled'
        };

        appointments.push(newApp);
        saveLocalData('appointments', appointments);
        return newApp;
    },
    updateAppointmentStatus: (id, status) => {
        const appointments = getLocalData('appointments');
        const app = appointments.find(a => a.appointment_id === id);
        if (!app) throw new Error('Appointment not found');
        app.status = status;
        saveLocalData('appointments', appointments);
        return app;
    },

    // Billing (Generated Columns Simulated here)
    getBilling: () => {
        const billing = getLocalData('billing');
        const patients = getLocalData('patients');
        const rooms = getLocalData('rooms');

        return billing.map(b => {
            const patient = patients.find(p => p.patient_id === b.patient_id);
            const room = rooms.find(r => r.room_id === b.room_id);
            return {
                ...b,
                patient_name: patient ? `${patient.first_name} ${patient.last_name}` : 'Unknown',
                room_number: room ? room.room_number : null
            };
        });
    },
    addBill: (bill) => {
        const billing = getLocalData('billing');
        const patients = getLocalData('patients');
        
        const patientExists = patients.some(p => p.patient_id === bill.patient_id);
        if (!patientExists) throw new Error('Patient not found');

        const total = parseFloat(bill.total_amount);
        const discount = parseFloat(bill.discount || 0);
        const tax = parseFloat(bill.tax_rate || 0);

        // Generated column math
        const final = total * (1.0 - discount / 100.0) * (1.0 + tax / 100.0);

        const newBill = {
            ...bill,
            bill_id: billing.length > 0 ? Math.max(...billing.map(b => b.bill_id)) + 1 : 1,
            total_amount: total,
            discount: discount,
            tax_rate: tax,
            final_amount: parseFloat(final.toFixed(2)), // Stored generated column logic
            status: bill.status || 'Pending'
        };

        billing.push(newBill);
        saveLocalData('billing', billing);
        return newBill;
    },
    updateBillStatus: (id, status) => {
        const billing = getLocalData('billing');
        const bill = billing.find(b => b.bill_id === id);
        if (!bill) throw new Error('Invoice not found');
        bill.status = status;
        saveLocalData('billing', billing);
        return bill;
    },

    // Aggregate Stats for Dashboard
    getStats: () => {
        const patients = getLocalData('patients');
        const rooms = getLocalData('rooms');
        const appointments = getLocalData('appointments');
        const billing = getLocalData('billing');

        const totalPatients = patients.length;
        const occupiedRooms = rooms.filter(r => r.status === 'Occupied').length;
        
        const todayStr = new Date().toISOString().split('T')[0];
        const todayAppointments = appointments.filter(a => a.appointment_date === todayStr && a.status !== 'Cancelled').length;

        const totalRevenue = billing
            .filter(b => b.status === 'Paid')
            .reduce((sum, b) => sum + parseFloat(b.final_amount), 0);

        // Rooms type breakdown
        const breakdownObj = {};
        rooms.forEach(r => {
            breakdownObj[r.room_type] = (breakdownObj[r.room_type] || 0) + 1;
        });
        const roomsBreakdown = Object.keys(breakdownObj).map(type => ({
            room_type: type,
            count: breakdownObj[type]
        }));

        // Recent admissions
        const recentAdmissions = rooms
            .filter(r => r.patient_id !== null)
            .map(r => {
                const patient = patients.find(p => p.patient_id === r.patient_id);
                return {
                    room_number: r.room_number,
                    room_type: r.room_type,
                    patient_name: patient ? `${patient.first_name} ${patient.last_name}` : 'Unknown',
                    dob: patient ? patient.dob : '',
                    blood_group: patient ? patient.blood_group : ''
                };
            });

        return {
            total_patients: totalPatients,
            occupied_rooms: occupiedRooms,
            today_appointments: todayAppointments,
            total_revenue: totalRevenue,
            rooms_breakdown: roomsBreakdown,
            recent_admissions: recentAdmissions
        };
    }
};
