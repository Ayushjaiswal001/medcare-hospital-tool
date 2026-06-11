# MedCare Smart Hospital Management System

MedCare is an enterprise-grade, cloud-backed Hospital Management System designed to digitize clinical and financial workflows. Built on a three-tier architecture, it features a **React 18** frontend, a **Node.js/Express** REST API backend, and a **PostgreSQL** relational database.

Developed by **Ayush Kumar** (USN: 1MV24CS034) and **Ayush Jaiswal** (USN: 1MV24CS033) for the IV Semester DBMS Lab Project.

---

## 🚀 Key Features

- **Patient Records & History**: Core profiles storing demographics, contact information, and blood group details with automated audit trails.
- **Roster & Schedule Management**: Active tracking of doctor shifts, specializations, and availability slots.
- **Overlapping Booking Prevention**: Double-booking is checked in the API controller and enforced at the database level by a unique composite index.
- **Automated Room occupancy Triggers**: Room availability is dynamically updated using database triggers (`trg_room_auto_status`) triggered by patient assignment.
- **Deterministic Billing Columns**: Invoice final amounts are computed directly inside the database using a stored generated column.
- **Role-Based Access Control (RBAC)**: Fine-grained access permissions restricting endpoints to three distinct roles: `Admin`, `Doctor`, and `Receptionist`.
- **JWT Stateless Session Auth**: Stateless authentication using secure bcrypt password hashing and token validation.

---

## 🛠️ Tech Stack
- **Frontend**: React 18 (Vite), Outfit Google Font, CSS variables, collapsible layout, interactive SVG dashboard graphs.
- **Backend**: Node.js, Express.js REST API. Security hardened with Helmet headers, CORS policies, Zod validations, and rate-limiting.
- **Database**: PostgreSQL 16 (Relational Schema in 3NF, stored triggers, composite unique index, generated column).
- **Fallback Mode**: Includes a fully interactive client-side and server-side in-memory mock engine that runs out-of-the-box if no database credentials are supplied.

---

## 📊 Database-Level Business Rules

MedCare enforces critical business constraints directly in the database:

### 1. Doctor Double-Booking Prevention Index
A composite unique index prevents two bookings for the same doctor at the same date and start time:
```sql
CREATE UNIQUE INDEX idx_appointments_no_double_booking 
ON appointments (doctor_id, appointment_date, start_time) 
WHERE status != 'Cancelled';
```

### 2. Auto-Occupancy Room Trigger
Toggles the room status to `Occupied` when a patient is assigned to a room, and reverts to `Available` on discharge:
```sql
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
```

### 3. Billing Stored Generated Column
Enforces consistent calculation of invoice amounts:
```sql
final_amount DECIMAL(10,2) GENERATED ALWAYS AS (total_amount * (1.0 - discount / 100.0) * (1.0 + tax_rate / 100.0)) STORED
```

---

## 💻 Local Setup & Execution

### 1. Database Setup (PostgreSQL)
1. Open your PostgreSQL console or pgAdmin.
2. Create a new database named `medcare`.
3. Import and execute the SQL script in [schema.sql](schema.sql) to set up tables, triggers, and indices.

### 2. Backend Setup
1. Navigate to the backend folder:
   ```bash
   cd backend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Copy the template `.env` and fill in your PostgreSQL connection string:
   ```env
   DB_HOST=localhost
   DB_USER=postgres
   DB_PASSWORD=your_password
   DB_NAME=medcare
   ```
4. Start the backend:
   ```bash
   npm run start
   ```

### 3. Frontend Setup
1. Navigate to the frontend folder:
   ```bash
   cd ../frontend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Launch the Vite development server:
   ```bash
   npm run dev
   ```
4. Open your browser to [http://localhost:5173/](http://localhost:5173/).

---

## 🔑 Demo Login Accounts
For testing and demo evaluation, you can use the quick login buttons or sign in with:
- **Admin**: `admin@medcare.com` (Password: `admin`)
- **Doctor**: `doctor@medcare.com` (Password: `admin`)
- **Receptionist**: `receptionist@medcare.com` (Password: `admin`)

---

## 📄 License
This project is licensed under the [MIT License](LICENSE).
