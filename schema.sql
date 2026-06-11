-- PostgreSQL 16 Schema for MedCare Smart Hospital Management System

-- Drop tables if they exist
DROP TABLE IF EXISTS billing CASCADE;
DROP TABLE IF EXISTS appointments CASCADE;
DROP TABLE IF EXISTS rooms CASCADE;
DROP TABLE IF EXISTS doctors CASCADE;
DROP TABLE IF EXISTS patients CASCADE;
DROP TABLE IF EXISTS users CASCADE;

-- Patients Table
CREATE TABLE patients (
    patient_id SERIAL PRIMARY KEY,
    first_name VARCHAR(50) NOT NULL,
    last_name VARCHAR(50) NOT NULL,
    dob DATE NOT NULL,
    gender VARCHAR(15) NOT NULL,
    phone VARCHAR(15) NOT NULL,
    blood_group VARCHAR(5) NOT NULL,
    emergency_contact VARCHAR(15) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Doctors Table
CREATE TABLE doctors (
    doctor_id SERIAL PRIMARY KEY,
    first_name VARCHAR(50) NOT NULL,
    last_name VARCHAR(50) NOT NULL,
    specialization VARCHAR(100) NOT NULL,
    license_number VARCHAR(50) NOT NULL UNIQUE,
    shift_start TIME NOT NULL,
    shift_end TIME NOT NULL,
    status VARCHAR(20) DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive'))
);

-- Rooms Table
CREATE TABLE rooms (
    room_id SERIAL PRIMARY KEY,
    room_number VARCHAR(10) NOT NULL UNIQUE,
    room_type VARCHAR(30) NOT NULL CHECK (room_type IN ('General Ward', 'Semi-Private', 'Private Suite', 'ICU')),
    floor INT NOT NULL,
    status VARCHAR(20) DEFAULT 'Available' CHECK (status IN ('Available', 'Occupied', 'Maintenance')),
    daily_rate DECIMAL(10,2) NOT NULL,
    patient_id INT REFERENCES patients(patient_id) ON DELETE SET NULL
);

-- Appointments Table
CREATE TABLE appointments (
    appointment_id SERIAL PRIMARY KEY,
    patient_id INT NOT NULL REFERENCES patients(patient_id) ON DELETE CASCADE,
    doctor_id INT NOT NULL REFERENCES doctors(doctor_id) ON DELETE CASCADE,
    appointment_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    status VARCHAR(20) DEFAULT 'Scheduled' CHECK (status IN ('Scheduled', 'Completed', 'Cancelled')),
    notes TEXT
);

-- Billing Table
CREATE TABLE billing (
    bill_id SERIAL PRIMARY KEY,
    patient_id INT NOT NULL REFERENCES patients(patient_id) ON DELETE CASCADE,
    appointment_id INT REFERENCES appointments(appointment_id) ON DELETE SET NULL,
    room_id INT REFERENCES rooms(room_id) ON DELETE SET NULL,
    total_amount DECIMAL(10,2) NOT NULL,
    discount DECIMAL(5,2) DEFAULT 0.00,
    tax_rate DECIMAL(5,2) DEFAULT 0.00,
    final_amount DECIMAL(10,2) GENERATED ALWAYS AS (total_amount * (1.0 - discount / 100.0) * (1.0 + tax_rate / 100.0)) STORED,
    payment_method VARCHAR(20) NOT NULL CHECK (payment_method IN ('Cash', 'Card', 'UPI', 'Online')),
    status VARCHAR(20) DEFAULT 'Pending' CHECK (status IN ('Pending', 'Paid', 'Cancelled')),
    bill_date DATE NOT NULL
);

-- Users Table
CREATE TABLE users (
    user_id SERIAL PRIMARY KEY,
    email VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('Admin', 'Doctor', 'Receptionist')),
    linked_id INT, -- Refers to doctor_id or patient_id if needed, else NULL
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 1. Trigger to update updated_at on patients
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER set_timestamp
BEFORE UPDATE ON patients
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

-- 2. Trigger to automatically toggle room status when patient is assigned/unassigned
CREATE OR REPLACE FUNCTION auto_update_room_status()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.patient_id IS NOT NULL THEN
        NEW.status := 'Occupied';
    ELSIF NEW.patient_id IS NULL AND OLD.patient_id IS NOT NULL THEN
        NEW.status := 'Available';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_room_auto_status
BEFORE UPDATE ON rooms
FOR EACH ROW
EXECUTE FUNCTION auto_update_room_status();

-- 3. Unique Composite Index to prevent double booking of doctors at the same slot
CREATE UNIQUE INDEX idx_appointments_no_double_booking 
ON appointments (doctor_id, appointment_date, start_time) 
WHERE status != 'Cancelled';

-- Insert Sample Data
INSERT INTO users (email, password_hash, role) VALUES 
('admin@medcare.com', '$2b$10$U9v3e.nN5N9zD/65fW9vKe9Dk/nL17/wJpxg/hP24bF5m798ZqI6W', 'Admin'), -- password: admin
('doctor@medcare.com', '$2b$10$U9v3e.nN5N9zD/65fW9vKe9Dk/nL17/wJpxg/hP24bF5m798ZqI6W', 'Doctor'), -- password: admin
('receptionist@medcare.com', '$2b$10$U9v3e.nN5N9zD/65fW9vKe9Dk/nL17/wJpxg/hP24bF5m798ZqI6W', 'Receptionist'); -- password: admin

INSERT INTO doctors (first_name, last_name, specialization, license_number, shift_start, shift_end) VALUES 
('Nagendra', 'Kumar', 'Cardiology', 'LIC-100239', '09:00:00', '17:00:00'),
('Anitha', 'T N', 'Neurology', 'LIC-998822', '10:00:00', '18:00:00');

INSERT INTO patients (first_name, last_name, dob, gender, phone, blood_group, emergency_contact) VALUES 
('Ayush', 'Kumar', '2004-05-15', 'Male', '9880011223', 'A+', '9880011224'),
('Ayush', 'Jaiswal', '2005-02-20', 'Male', '9770011223', 'O+', '9770011224');

INSERT INTO rooms (room_number, room_type, floor, status, daily_rate, patient_id) VALUES 
('101-A', 'General Ward', 1, 'Available', 800.00, NULL),
('102-B', 'Semi-Private', 1, 'Available', 1500.00, NULL),
('201-P', 'Private Suite', 2, 'Available', 3500.00, NULL),
('301-I', 'ICU', 3, 'Available', 8000.00, NULL);
