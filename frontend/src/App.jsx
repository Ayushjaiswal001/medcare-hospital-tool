import React, { useState, useEffect } from 'react';
import { localDb } from './mockClientDb';
import './App.css';

const API_BASE = 'http://localhost:5000/api';

function App() {
    // Authentication State
    const [user, setUser] = useState(() => {
        const saved = localStorage.getItem('medcare_user');
        return saved ? JSON.parse(saved) : null;
    });
    
    // Connection mode state (Automatic detection: API vs client-side Mock)
    const [isMockMode, setIsMockMode] = useState(true);
    const [loginEmail, setLoginEmail] = useState('');
    const [loginPassword, setLoginPassword] = useState('');
    const [loginError, setLoginError] = useState('');

    // Tab state
    const [activeTab, setActiveTab] = useState('dashboard');
    
    // Data list states
    const [patients, setPatients] = useState([]);
    const [doctors, setDoctors] = useState([]);
    const [appointments, setAppointments] = useState([]);
    const [rooms, setRooms] = useState([]);
    const [billing, setBilling] = useState([]);
    const [stats, setStats] = useState({
        total_patients: 0,
        occupied_rooms: 0,
        today_appointments: 0,
        total_revenue: 0,
        rooms_breakdown: [],
        recent_admissions: []
    });

    // Loading states
    const [loading, setLoading] = useState(false);
    const [toasts, setToasts] = useState([]);

    // Search query states
    const [searchPatient, setSearchPatient] = useState('');

    // Modal Visibility flags
    const [modals, setModals] = useState({
        patient: false,
        doctor: false,
        appointment: false,
        room: false, // Admitting patient modal
        bill: false
    });

    // Form states
    const [patientForm, setPatientForm] = useState({ first_name: '', last_name: '', dob: '', gender: 'Male', phone: '', blood_group: 'O+', emergency_contact: '' });
    const [doctorForm, setDoctorForm] = useState({ first_name: '', last_name: '', specialization: '', license_number: '', shift_start: '09:00:00', shift_end: '17:00:00' });
    const [appForm, setAppForm] = useState({ patient_id: '', doctor_id: '', appointment_date: '', start_time: '', end_time: '', notes: '' });
    const [roomAssignForm, setRoomAssignForm] = useState({ room_id: '', room_number: '', patient_id: '' });
    const [billForm, setBillForm] = useState({ patient_id: '', appointment_id: '', room_id: '', total_amount: '', discount: 0, tax_rate: 0, payment_method: 'UPI', status: 'Pending', bill_date: '' });

    // Custom alerts (like overlap warning)
    const [formAlert, setFormAlert] = useState('');

    // Toast manager helper
    const showToast = (message, type = 'success') => {
        const id = Date.now();
        setToasts(prev => [...prev, { id, message, type }]);
        setTimeout(() => {
            setToasts(prev => prev.filter(t => t.id !== id));
        }, 3000);
    };

    // Auto-detect Server connection
    useEffect(() => {
        const checkConnection = async () => {
            try {
                const res = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(1000) });
                if (res.ok) {
                    setIsMockMode(false);
                    console.log("⚡ Connected to Live REST API Server");
                }
            } catch (err) {
                setIsMockMode(true);
                console.log("ℹ️ Running in Offline Local Demo Mode");
            }
        };
        checkConnection();
    }, [user]);

    // Set default dates in form inputs
    useEffect(() => {
        const todayStr = new Date().toISOString().split('T')[0];
        setAppForm(prev => ({ ...prev, appointment_date: todayStr }));
        setBillForm(prev => ({ ...prev, bill_date: todayStr }));
    }, []);

    // Load tab-related data
    useEffect(() => {
        if (user) {
            loadTabContent();
        }
    }, [user, activeTab, isMockMode]);

    // Unified API fetching caller
    const request = async (method, path, body = null) => {
        if (isMockMode) {
            // Run client-side local database simulation
            return runMockRequest(method, path, body);
        }

        // Run HTTP REST API request to Node.js backend
        try {
            const headers = {
                'Content-Type': 'application/json'
            };
            if (user && user.token) {
                headers['Authorization'] = `Bearer ${user.token}`;
            }

            const config = {
                method,
                headers
            };
            if (body) {
                config.body = JSON.stringify(body);
            }

            const res = await fetch(`${API_BASE}${path}`, config);
            
            if (res.status === 401 || res.status === 403) {
                // If token expired/unauthorized
                const errData = await res.json();
                showToast(errData.error || 'Unauthorized access.', 'error');
                if (res.status === 401) {
                    handleLogout();
                }
                throw new Error(errData.error);
            }

            if (!res.ok) {
                const errData = await res.json();
                throw new Error(errData.error || 'Server request failed.');
            }

            return await res.json();
        } catch (err) {
            console.warn("API request failed, trying client fallback: ", err.message);
            // If API server goes down midway, switch back to client mock automatically
            setIsMockMode(true);
            showToast("Server connection lost. Switching to Local Demo Mode.", "error");
            return runMockRequest(method, path, body);
        }
    };

    // Client-side local DB query routing
    const runMockRequest = (method, path, body) => {
        try {
            if (path === '/auth/login') {
                return localDb.login(body.email, body.password);
            }
            if (path === '/patients') {
                if (method === 'GET') return localDb.getPatients();
                if (method === 'POST') return localDb.addPatient(body);
            }
            if (path.startsWith('/patients/')) {
                const id = parseInt(path.split('/')[2]);
                if (method === 'DELETE') return localDb.deletePatient(id);
            }
            if (path === '/doctors') {
                if (method === 'GET') return localDb.getDoctors();
                if (method === 'POST') return localDb.addDoctor(body);
            }
            if (path === '/appointments') {
                if (method === 'GET') return localDb.getAppointments();
                if (method === 'POST') return localDb.addAppointment(body);
            }
            if (path.startsWith('/appointments/') && path.endsWith('/status')) {
                const id = parseInt(path.split('/')[2]);
                return localDb.updateAppointmentStatus(id, body.status);
            }
            if (path === '/rooms') {
                return localDb.getRooms();
            }
            if (path.startsWith('/rooms/') && path.endsWith('/occupant')) {
                const id = parseInt(path.split('/')[2]);
                return localDb.updateRoomOccupant(id, body.patient_id);
            }
            if (path.startsWith('/rooms/') && path.endsWith('/maintenance')) {
                const id = parseInt(path.split('/')[2]);
                return localDb.updateRoomMaintenance(id, body.status);
            }
            if (path === '/billing') {
                if (method === 'GET') return localDb.getBilling();
                if (method === 'POST') return localDb.addBill(body);
            }
            if (path.startsWith('/billing/') && path.endsWith('/status')) {
                const id = parseInt(path.split('/')[2]);
                return localDb.updateBillStatus(id, body.status);
            }
            if (path === '/billing/stats') {
                return localDb.getStats();
            }
        } catch (err) {
            throw err;
        }
    };

    const loadTabContent = async () => {
        setLoading(true);
        try {
            if (activeTab === 'dashboard') {
                const statsData = await request('GET', '/billing/stats');
                setStats(statsData);
            } else if (activeTab === 'patients') {
                const patientsData = await request('GET', '/patients');
                setPatients(patientsData);
            } else if (activeTab === 'doctors') {
                const doctorsData = await request('GET', '/doctors');
                setDoctors(doctorsData);
            } else if (activeTab === 'appointments') {
                const appointmentsData = await request('GET', '/appointments');
                const patientsData = await request('GET', '/patients');
                const doctorsData = await request('GET', '/doctors');
                setAppointments(appointmentsData);
                setPatients(patientsData);
                setDoctors(doctorsData);
            } else if (activeTab === 'rooms') {
                const roomsData = await request('GET', '/rooms');
                const patientsData = await request('GET', '/patients');
                setRooms(roomsData);
                setPatients(patientsData);
            } else if (activeTab === 'billing') {
                const billingData = await request('GET', '/billing');
                const patientsData = await request('GET', '/patients');
                const roomsData = await request('GET', '/rooms');
                const appointmentsData = await request('GET', '/appointments');
                setBilling(billingData);
                setPatients(patientsData);
                setRooms(roomsData);
                setAppointments(appointmentsData);
            }
        } catch (err) {
            console.error("Failed to load content for tab: ", activeTab, err);
        } finally {
            setLoading(false);
        }
    };

    // User authentication handlers
    const handleLogin = async (e) => {
        e.preventDefault();
        setLoginError('');
        try {
            // Using API path for auth
            const data = await request('POST', '/auth/login', { email: loginEmail, password: loginPassword });
            setUser(data.user);
            localStorage.setItem('medcare_user', JSON.stringify(data.user));
            if (data.token) {
                setUser({ ...data.user, token: data.token });
                localStorage.setItem('medcare_user', JSON.stringify({ ...data.user, token: data.token }));
            }
            showToast(`Welcome back, ${data.user.email}!`);
        } catch (err) {
            setLoginError(err.message || 'Login failed.');
        }
    };

    const handleLogout = () => {
        setUser(null);
        localStorage.removeItem('medcare_user');
        showToast("Logged out successfully.");
    };

    const selectQuickRole = (role) => {
        const emailMap = {
            Admin: 'admin@medcare.com',
            Doctor: 'doctor@medcare.com',
            Receptionist: 'receptionist@medcare.com'
        };
        setLoginEmail(emailMap[role]);
        setLoginPassword('admin');
    };

    // Submissions
    // 1. Add Patient
    const handleAddPatient = async (e) => {
        e.preventDefault();
        try {
            await request('POST', '/patients', patientForm);
            showToast('Patient record registered successfully.');
            setModals(prev => ({ ...prev, patient: false }));
            setPatientForm({ first_name: '', last_name: '', dob: '', gender: 'Male', phone: '', blood_group: 'O+', emergency_contact: '' });
            loadTabContent();
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    // 2. Delete Patient
    const handleDeletePatient = async (id) => {
        if (confirm("Are you sure? This will delete the patient and all their appointments and invoices due to relational database integrity!")) {
            try {
                await request('DELETE', `/patients/${id}`);
                showToast("Patient record and billing history removed.");
                loadTabContent();
            } catch (err) {
                showToast(err.message, 'error');
            }
        }
    };

    // 3. Add Doctor
    const handleAddDoctor = async (e) => {
        e.preventDefault();
        try {
            await request('POST', '/doctors', doctorForm);
            showToast('Doctor roster slot created.');
            setModals(prev => ({ ...prev, doctor: false }));
            setDoctorForm({ first_name: '', last_name: '', specialization: '', license_number: '', shift_start: '09:00:00', shift_end: '17:00:00' });
            loadTabContent();
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    // 4. Add Appointment
    const handleAddAppointment = async (e) => {
        e.preventDefault();
        setFormAlert('');
        const payload = {
            ...appForm,
            patient_id: parseInt(appForm.patient_id),
            doctor_id: parseInt(appForm.doctor_id)
        };

        try {
            await request('POST', '/appointments', payload);
            showToast('Appointment booked successfully!');
            setModals(prev => ({ ...prev, appointment: false }));
            setAppForm(prev => ({ ...prev, patient_id: '', doctor_id: '', notes: '' }));
            loadTabContent();
        } catch (err) {
            // Overlapping booking warning message
            setFormAlert(err.message);
            showToast(err.message, 'error');
        }
    };

    // 5. Update Appointment status
    const handleUpdateAppointment = async (id, status) => {
        try {
            await request('PATCH', `/appointments/${id}/status`, { status });
            showToast(`Appointment marked as ${status}.`);
            loadTabContent();
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    // 6. Admit patient to room
    const handleAdmitPatient = async (e) => {
        e.preventDefault();
        try {
            await request('PATCH', `/rooms/${roomAssignForm.room_id}/occupant`, {
                patient_id: roomAssignForm.patient_id ? parseInt(roomAssignForm.patient_id) : null
            });
            showToast(roomAssignForm.patient_id ? 'Patient admitted to room.' : 'Patient discharged from room.');
            setModals(prev => ({ ...prev, room: false }));
            loadTabContent();
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    // 7. Discharge patient directly
    const handleDischargePatient = async (roomId) => {
        try {
            await request('PATCH', `/rooms/${roomId}/occupant`, { patient_id: null });
            showToast('Patient discharged. Room status set to Available.');
            loadTabContent();
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    // 8. Add Bill
    const handleAddBill = async (e) => {
        e.preventDefault();
        const payload = {
            ...billForm,
            patient_id: parseInt(billForm.patient_id),
            appointment_id: billForm.appointment_id ? parseInt(billForm.appointment_id) : null,
            room_id: billForm.room_id ? parseInt(billForm.room_id) : null,
            total_amount: parseFloat(billForm.total_amount),
            discount: parseFloat(billForm.discount),
            tax_rate: parseFloat(billForm.tax_rate)
        };

        try {
            const result = await request('POST', '/billing', payload);
            showToast(`Invoice generated. Final amount calculated: ₹${result.final_amount}`);
            setModals(prev => ({ ...prev, bill: false }));
            setBillForm(prev => ({ ...prev, patient_id: '', appointment_id: '', room_id: '', total_amount: '', discount: 0, tax_rate: 0 }));
            loadTabContent();
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    // 9. Update Bill Status
    const handleUpdateBill = async (id, status) => {
        try {
            await request('PATCH', `/billing/${id}/status`, { status });
            showToast(`Invoice set as ${status}.`);
            loadTabContent();
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    // Filter patients list
    const filteredPatients = patients.filter(p => {
        const full = `${p.first_name} ${p.last_name}`.toLowerCase();
        const num = p.patient_id.toString();
        const phone = p.phone.toLowerCase();
        const query = searchPatient.toLowerCase();
        return full.includes(query) || num.includes(query) || phone.includes(query);
    });

    if (!user) {
        return (
            <div class="login-container">
                <div class="login-card">
                    <div class="login-header">
                        <div class="login-logo">
                            <i class="fa-solid fa-heart-pulse"></i>
                            <span>MED<span>CARE</span></span>
                        </div>
                        <p class="login-subtitle">Smart Hospital Information System</p>
                    </div>

                    <form class="modal-form" onSubmit={handleLogin}>
                        {loginError && <div class="alert-banner"><i class="fa-solid fa-circle-exclamation"></i> {loginError}</div>}
                        
                        <div class="form-group">
                            <label>Email Address</label>
                            <input 
                                type="email" 
                                required 
                                value={loginEmail} 
                                onChange={(e) => setLoginEmail(e.target.value)} 
                                placeholder="name@hospital.com" 
                            />
                        </div>
                        <div class="form-group">
                            <label>Password</label>
                            <input 
                                type="password" 
                                required 
                                value={loginPassword} 
                                onChange={(e) => setLoginPassword(e.target.value)} 
                                placeholder="••••••••" 
                            />
                        </div>

                        <button type="submit" class="btn btn-primary w-full mt-4">Sign In</button>
                    </form>

                    <div class="quick-roles">
                        <p>Demo Quick Login Roles</p>
                        <div class="role-buttons">
                            <button type="button" class="btn-role-quick" onClick={() => selectQuickRole('Admin')}>Admin</button>
                            <button type="button" class="btn-role-quick" onClick={() => selectQuickRole('Doctor')}>Doctor</button>
                            <button type="button" class="btn-role-quick" onClick={() => selectQuickRole('Receptionist')}>Reception</button>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div class="app-container">
            {/* Sidebar */}
            <aside class="sidebar">
                <div class="logo">
                    <i class="fa-solid fa-heart-pulse logo-icon"></i>
                    <span class="logo-text">MED<span>CARE</span></span>
                </div>

                <div class="user-badge">
                    <span class="user-role">{user.role}</span>
                    <span class="user-email">{user.email}</span>
                </div>

                <nav class="nav-menu">
                    <button class={`nav-item ${activeTab === 'dashboard' ? 'active' : ''}`} onClick={() => setActiveTab('dashboard')}>
                        <i class="fa-solid fa-chart-line"></i>
                        <span>Dashboard</span>
                    </button>
                    <button class={`nav-item ${activeTab === 'patients' ? 'active' : ''}`} onClick={() => setActiveTab('patients')}>
                        <i class="fa-solid fa-user-injured"></i>
                        <span>Patients</span>
                    </button>
                    <button class={`nav-item ${activeTab === 'doctors' ? 'active' : ''}`} onClick={() => setActiveTab('doctors')}>
                        <i class="fa-solid fa-user-md"></i>
                        <span>Doctors</span>
                    </button>
                    <button class={`nav-item ${activeTab === 'appointments' ? 'active' : ''}`} onClick={() => setActiveTab('appointments')}>
                        <i class="fa-solid fa-calendar-alt"></i>
                        <span>Appointments</span>
                    </button>
                    <button class={`nav-item ${activeTab === 'rooms' ? 'active' : ''}`} onClick={() => setActiveTab('rooms')}>
                        <i class="fa-solid fa-procedures"></i>
                        <span>Rooms & Wards</span>
                    </button>
                    {user.role !== 'Doctor' && (
                        <button class={`nav-item ${activeTab === 'billing' ? 'active' : ''}`} onClick={() => setActiveTab('billing')}>
                            <i class="fa-solid fa-file-invoice-dollar"></i>
                            <span>Billing</span>
                        </button>
                    )}
                </nav>

                <button class="btn-logout" onClick={handleLogout}>
                    <i class="fa-solid fa-sign-out-alt"></i>
                    <span>Log Out</span>
                </button>
            </aside>

            {/* Main Content */}
            <main class="main-content">
                <header class="top-bar">
                    <div class="page-title-section">
                        <h1>
                            {activeTab === 'dashboard' && 'Operations Dashboard'}
                            {activeTab === 'patients' && 'Patients Management'}
                            {activeTab === 'doctors' && 'Doctors Roster'}
                            {activeTab === 'appointments' && 'Appointment Scheduler'}
                            {activeTab === 'rooms' && 'Room Allocation'}
                            {activeTab === 'billing' && 'Billing Invoices'}
                        </h1>
                        <span class="mode-badge">
                            {isMockMode ? '🔌 Demo Mode' : '⚡ Live PostgreSQL DB'}
                        </span>
                    </div>

                    <div class="action-buttons">
                        {activeTab === 'patients' && user.role !== 'Doctor' && (
                            <button class="btn btn-primary" onClick={() => setModals(prev => ({ ...prev, patient: true }))}>
                                <i class="fa-solid fa-plus"></i> Add Patient
                            </button>
                        )}
                        {activeTab === 'doctors' && user.role === 'Admin' && (
                            <button class="btn btn-primary" onClick={() => setModals(prev => ({ ...prev, doctor: true }))}>
                                <i class="fa-solid fa-plus"></i> Add Doctor
                            </button>
                        )}
                        {activeTab === 'appointments' && user.role !== 'Doctor' && (
                            <button class="btn btn-primary" onClick={() => setModals(prev => ({ ...prev, appointment: true }))}>
                                <i class="fa-solid fa-calendar-plus"></i> Book Appointment
                            </button>
                        )}
                        {activeTab === 'billing' && user.role !== 'Doctor' && (
                            <button class="btn btn-primary" onClick={() => setModals(prev => ({ ...prev, bill: true }))}>
                                <i class="fa-solid fa-file-invoice"></i> Generate Invoice
                            </button>
                        )}
                    </div>
                </header>

                {/* Dashboard Tab */}
                {activeTab === 'dashboard' && (
                    <div>
                        <div class="stats-grid">
                            <div class="stat-card">
                                <div class="stat-icon blue"><i class="fa-solid fa-user-injured"></i></div>
                                <div class="stat-content">
                                    <span class="stat-label">Total Patients</span>
                                    <span class="stat-val">{stats.total_patients}</span>
                                </div>
                            </div>
                            <div class="stat-card">
                                <div class="stat-icon orange"><i class="fa-solid fa-procedures"></i></div>
                                <div class="stat-content">
                                    <span class="stat-label">Beds Occupied</span>
                                    <span class="stat-val">{stats.occupied_rooms}</span>
                                </div>
                            </div>
                            <div class="stat-card">
                                <div class="stat-icon green"><i class="fa-solid fa-calendar-check"></i></div>
                                <div class="stat-content">
                                    <span class="stat-label">Today's bookings</span>
                                    <span class="stat-val">{stats.today_appointments}</span>
                                </div>
                            </div>
                            <div class="stat-card">
                                <div class="stat-icon rose"><i class="fa-solid fa-indian-rupee-sign"></i></div>
                                <div class="stat-content">
                                    <span class="stat-label">Total Earnings</span>
                                    <span class="stat-val">₹{stats.total_revenue.toLocaleString('en-IN')}</span>
                                </div>
                            </div>
                        </div>

                        <div class="dashboard-details-grid">
                            <div class="chart-card">
                                <h3>Wards Capacity Distribution</h3>
                                {stats.rooms_breakdown.length === 0 ? (
                                    <p class="text-muted text-center py-4">No rooms distribution data.</p>
                                ) : (
                                    // Custom Interactive SVG Chart Component
                                    <svg class="svg-chart" viewBox="0 0 400 200">
                                        {/* Chart Axis Grid Lines */}
                                        <line x1="40" y1="20" x2="40" y2="170" class="grid-line" />
                                        <line x1="40" y1="170" x2="380" y2="170" class="grid-line" />
                                        <line x1="40" y1="95" x2="380" y2="95" class="grid-line" style={{ strokeDasharray: '4 4' }} />
                                        
                                        {/* Bars */}
                                        {stats.rooms_breakdown.map((item, idx) => {
                                            const maxCount = Math.max(...stats.rooms_breakdown.map(r => r.count), 1);
                                            const barHeight = (item.count / maxCount) * 120;
                                            const x = 70 + idx * 80;
                                            const y = 170 - barHeight;
                                            return (
                                                <g key={item.room_type}>
                                                    <rect 
                                                        x={x} 
                                                        y={y} 
                                                        width="35" 
                                                        height={barHeight} 
                                                        class="bar-rect" 
                                                        rx="4" 
                                                    />
                                                    <text x={x + 17} y={y - 8} textAnchor="middle" class="chart-text" style={{ fill: '#fff', fontWeight: 'bold' }}>
                                                        {item.count}
                                                    </text>
                                                    <text x={x + 17} y="185" textAnchor="middle" class="chart-text">
                                                        {item.room_type.split(' ')[0]}
                                                    </text>
                                                </g>
                                            );
                                        })}
                                    </svg>
                                )}
                            </div>

                            <div class="quick-view-card">
                                <h3>Admitted Patients</h3>
                                <div class="activity-list">
                                    {stats.recent_admissions.length === 0 ? (
                                        <p class="text-muted text-center py-4">No patients currently admitted.</p>
                                    ) : (
                                        stats.recent_admissions.slice(0, 4).map((adm, index) => (
                                            <div class="activity-item" key={index}>
                                                <div class="activity-badge">{adm.room_number.substring(0, 2)}</div>
                                                <div class="activity-info">
                                                    <p class="activity-text"><span>{adm.patient_name}</span> in Room {adm.room_number}</p>
                                                    <p class="activity-sub">{adm.room_type} | Blood Group: {adm.blood_group}</p>
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Patients Tab */}
                {activeTab === 'patients' && (
                    <div>
                        <div class="filter-container">
                            <div class="search-box">
                                <i class="fa-solid fa-search"></i>
                                <input 
                                    type="text" 
                                    placeholder="Search by ID, name or phone..." 
                                    value={searchPatient} 
                                    onChange={(e) => setSearchPatient(e.target.value)} 
                                />
                            </div>
                        </div>

                        <div class="table-wrapper">
                            <table class="med-table">
                                <thead>
                                    <tr>
                                        <th>Patient ID</th>
                                        <th>Full Name</th>
                                        <th>Age / DOB</th>
                                        <th>Gender</th>
                                        <th>Contact</th>
                                        <th>Blood</th>
                                        <th>Emergency Contact</th>
                                        {user.role === 'Admin' && <th class="text-right">Action</th>}
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredPatients.length === 0 ? (
                                        <tr><td colspan="8" class="text-center py-4 text-muted">No patient records found.</td></tr>
                                    ) : (
                                        filteredPatients.map(p => {
                                            const ageStr = Math.floor((new Date() - new Date(p.dob)) / 31557600000);
                                            return (
                                                <tr key={p.patient_id}>
                                                    <td><strong>#{p.patient_id}</strong></td>
                                                    <td>{p.first_name} {p.last_name}</td>
                                                    <td>{ageStr} yrs ({p.dob})</td>
                                                    <td>{p.gender}</td>
                                                    <td>{p.phone}</td>
                                                    <td><span class="badge badge-active">{p.blood_group}</span></td>
                                                    <td>{p.emergency_contact}</td>
                                                    {user.role === 'Admin' && (
                                                        <td class="text-right">
                                                            <button class="btn btn-danger-sm" onClick={() => handleDeletePatient(p.patient_id)}>
                                                                <i class="fa-solid fa-trash-can"></i>
                                                            </button>
                                                        </td>
                                                    )}
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {/* Doctors Tab */}
                {activeTab === 'doctors' && (
                    <div class="table-wrapper">
                        <table class="med-table">
                            <thead>
                                <tr>
                                    <th>Doctor ID</th>
                                    <th>Name</th>
                                    <th>Specialization</th>
                                    <th>License</th>
                                    <th>Shift timings</th>
                                    <th>Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {doctors.length === 0 ? (
                                    <tr><td colspan="6" class="text-center py-4 text-muted">No doctors found.</td></tr>
                                ) : (
                                    doctors.map(d => (
                                        <tr key={d.doctor_id}>
                                            <td><strong>#{d.doctor_id}</strong></td>
                                            <td>Dr. {d.first_name} {d.last_name}</td>
                                            <td>{d.specialization}</td>
                                            <td><code>{d.license_number}</code></td>
                                            <td><i class="fa-regular fa-clock mr-2"></i>{d.shift_start.substring(0, 5)} - {d.shift_end.substring(0, 5)}</td>
                                            <td>
                                                <span class={`badge ${d.status === 'Active' ? 'badge-available' : 'badge-inactive'}`}>
                                                    {d.status}
                                                </span>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                )}

                {/* Appointments Tab */}
                {activeTab === 'appointments' && (
                    <div class="table-wrapper">
                        <table class="med-table">
                            <thead>
                                <tr>
                                    <th>App. ID</th>
                                    <th>Patient</th>
                                    <th>Doctor</th>
                                    <th>Date</th>
                                    <th>Timing</th>
                                    <th>Notes</th>
                                    <th>Status</th>
                                    {user.role !== 'Doctor' && <th class="text-right">Actions</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {appointments.length === 0 ? (
                                    <tr><td colspan="8" class="text-center py-4 text-muted">No appointments scheduled.</td></tr>
                                ) : (
                                    appointments.map(a => (
                                        <tr key={a.appointment_id}>
                                            <td><strong>#{a.appointment_id}</strong></td>
                                            <td>{a.patient_name}</td>
                                            <td>Dr. {a.doctor_name} <small class="text-muted">({a.doctor_specialization})</small></td>
                                            <td>{a.appointment_date}</td>
                                            <td>{a.start_time.substring(0, 5)} - {a.end_time.substring(0, 5)}</td>
                                            <td><span class="text-muted">{a.notes || '-'}</span></td>
                                            <td>
                                                <span class={`badge badge-${a.status.toLowerCase()}`}>
                                                    {a.status}
                                                </span>
                                            </td>
                                            {user.role !== 'Doctor' && (
                                                <td class="text-right">
                                                    {a.status === 'Scheduled' && (
                                                        <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'flex-end' }}>
                                                            <button class="btn btn-success-sm" onClick={() => handleUpdateAppointment(a.appointment_id, 'Completed')}>
                                                                <i class="fa-solid fa-check"></i> Complete
                                                            </button>
                                                            <button class="btn btn-danger-sm" onClick={() => handleUpdateAppointment(a.appointment_id, 'Cancelled')}>
                                                                <i class="fa-solid fa-ban"></i> Cancel
                                                            </button>
                                                        </div>
                                                    )}
                                                </td>
                                            )}
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                )}

                {/* Rooms Tab */}
                {activeTab === 'rooms' && (
                    <div>
                        <div class="rooms-grid">
                            {rooms.map(room => (
                                <div class="room-card" key={room.room_id}>
                                    <div class="room-header">
                                        <span class="room-num">{room.room_number}</span>
                                        <span class={`badge badge-${room.status.toLowerCase()}`}>{room.status}</span>
                                    </div>
                                    <div class="room-type">{room.room_type}</div>
                                    <div class="room-floor">Floor {room.floor}</div>
                                    
                                    <div class="room-occupant">
                                        {room.patient_id ? (
                                            <div>
                                                <span class="text-muted" style={{ fontSize: '0.7rem' }}>PATIENT</span>
                                                <p style={{ fontWeight: '600' }}>{room.patient_name}</p>
                                            </div>
                                        ) : (
                                            <span class="text-muted" style={{ fontStyle: 'italic', fontSize: '0.8rem' }}>Unoccupied</span>
                                        )}
                                    </div>

                                    <div class="room-header mt-4">
                                        <span class="room-rate">₹{parseFloat(room.daily_rate).toLocaleString('en-IN')}/day</span>
                                        {user.role !== 'Doctor' && (
                                            <div class="room-actions">
                                                {room.patient_id ? (
                                                    <button class="btn btn-danger-sm" onClick={() => handleDischargePatient(room.room_id)}>
                                                        Discharge
                                                    </button>
                                                ) : (
                                                    <button 
                                                        class="btn btn-primary btn-success-sm" 
                                                        disabled={room.status === 'Maintenance'}
                                                        onClick={() => {
                                                            setRoomAssignForm({ room_id: room.room_id, room_number: room.room_number, patient_id: '' });
                                                            setModals(prev => ({ ...prev, room: true }));
                                                        }}
                                                    >
                                                        Admit
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* Billing Tab */}
                {activeTab === 'billing' && user.role !== 'Doctor' && (
                    <div class="table-wrapper">
                        <table class="med-table">
                            <thead>
                                <tr>
                                    <th>Bill ID</th>
                                    <th>Patient</th>
                                    <th>Date</th>
                                    <th>Base Amount</th>
                                    <th>Discount</th>
                                    <th>Tax Rate</th>
                                    <th>Final Amount</th>
                                    <th>Method</th>
                                    <th>Status</th>
                                    <th class="text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {billing.length === 0 ? (
                                    <tr><td colspan="10" class="text-center py-4 text-muted">No billing invoices found.</td></tr>
                                ) : (
                                    billing.map(b => (
                                        <tr key={b.bill_id}>
                                            <td><strong>#{b.bill_id}</strong></td>
                                            <td>{b.patient_name}</td>
                                            <td>{b.bill_date}</td>
                                            <td>₹{parseFloat(b.total_amount).toLocaleString('en-IN')}</td>
                                            <td>{b.discount}%</td>
                                            <td>{b.tax_rate}%</td>
                                            <td><strong style={{ color: '#fff' }}>₹{parseFloat(b.final_amount).toLocaleString('en-IN')}</strong></td>
                                            <td><span class="badge badge-inactive">{b.payment_method}</span></td>
                                            <td>
                                                <span class={`badge badge-${b.status.toLowerCase()}`}>
                                                    {b.status}
                                                </span>
                                            </td>
                                            <td class="text-right">
                                                {b.status === 'Pending' && (
                                                    <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'flex-end' }}>
                                                        <button class="btn btn-success-sm" onClick={() => handleUpdateBill(b.bill_id, 'Paid')}>
                                                            <i class="fa-solid fa-circle-check"></i> Collect Payment
                                                        </button>
                                                        <button class="btn btn-danger-sm" onClick={() => handleUpdateBill(b.bill_id, 'Cancelled')}>
                                                            Cancel
                                                        </button>
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
            </main>

            {/* Modal: Add Patient */}
            {modals.patient && (
                <div class="modal-overlay" onClick={() => setModals(prev => ({ ...prev, patient: false }))}>
                    <div class="modal-content" onClick={(e) => e.stopPropagation()}>
                        <div class="modal-header">
                            <h2>Register New Patient</h2>
                            <button class="modal-close-btn" onClick={() => setModals(prev => ({ ...prev, patient: false }))}><i class="fa-solid fa-xmark"></i></button>
                        </div>
                        <div class="modal-body">
                            <form class="modal-form" onSubmit={handleAddPatient}>
                                <div class="form-row">
                                    <div class="form-group">
                                        <label>First Name *</label>
                                        <input type="text" required value={patientForm.first_name} onChange={(e) => setPatientForm({...patientForm, first_name: e.target.value})} />
                                    </div>
                                    <div class="form-group">
                                        <label>Last Name *</label>
                                        <input type="text" required value={patientForm.last_name} onChange={(e) => setPatientForm({...patientForm, last_name: e.target.value})} />
                                    </div>
                                </div>
                                <div class="form-row">
                                    <div class="form-group">
                                        <label>Date of Birth *</label>
                                        <input type="date" required value={patientForm.dob} onChange={(e) => setPatientForm({...patientForm, dob: e.target.value})} />
                                    </div>
                                    <div class="form-group">
                                        <label>Gender *</label>
                                        <select value={patientForm.gender} onChange={(e) => setPatientForm({...patientForm, gender: e.target.value})}>
                                            <option value="Male">Male</option>
                                            <option value="Female">Female</option>
                                            <option value="Other">Other</option>
                                        </select>
                                    </div>
                                </div>
                                <div class="form-row">
                                    <div class="form-group">
                                        <label>Contact Phone *</label>
                                        <input type="tel" required value={patientForm.phone} onChange={(e) => setPatientForm({...patientForm, phone: e.target.value})} />
                                    </div>
                                    <div class="form-group">
                                        <label>Blood Group *</label>
                                        <select value={patientForm.blood_group} onChange={(e) => setPatientForm({...patientForm, blood_group: e.target.value})}>
                                            <option value="A+">A+</option>
                                            <option value="A-">A-</option>
                                            <option value="B+">B+</option>
                                            <option value="B-">B-</option>
                                            <option value="AB+">AB+</option>
                                            <option value="AB-">AB-</option>
                                            <option value="O+">O+</option>
                                            <option value="O-">O-</option>
                                        </select>
                                    </div>
                                </div>
                                <div class="form-group full-width">
                                    <label>Emergency Contact Number *</label>
                                    <input type="tel" required value={patientForm.emergency_contact} onChange={(e) => setPatientForm({...patientForm, emergency_contact: e.target.value})} />
                                </div>
                                <div class="form-actions">
                                    <button type="button" class="btn btn-ghost" onClick={() => setModals(prev => ({ ...prev, patient: false }))}>Cancel</button>
                                    <button type="submit" class="btn btn-primary">Save Patient</button>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal: Add Doctor */}
            {modals.doctor && (
                <div class="modal-overlay" onClick={() => setModals(prev => ({ ...prev, doctor: false }))}>
                    <div class="modal-content" onClick={(e) => e.stopPropagation()}>
                        <div class="modal-header">
                            <h2>Add Doctor Profile</h2>
                            <button class="modal-close-btn" onClick={() => setModals(prev => ({ ...prev, doctor: false }))}><i class="fa-solid fa-xmark"></i></button>
                        </div>
                        <div class="modal-body">
                            <form class="modal-form" onSubmit={handleAddDoctor}>
                                <div class="form-row">
                                    <div class="form-group">
                                        <label>First Name *</label>
                                        <input type="text" required value={doctorForm.first_name} onChange={(e) => setDoctorForm({...doctorForm, first_name: e.target.value})} />
                                    </div>
                                    <div class="form-group">
                                        <label>Last Name *</label>
                                        <input type="text" required value={doctorForm.last_name} onChange={(e) => setDoctorForm({...doctorForm, last_name: e.target.value})} />
                                    </div>
                                </div>
                                <div class="form-row">
                                    <div class="form-group">
                                        <label>Specialization *</label>
                                        <input type="text" required placeholder="e.g. Cardiology" value={doctorForm.specialization} onChange={(e) => setDoctorForm({...doctorForm, specialization: e.target.value})} />
                                    </div>
                                    <div class="form-group">
                                        <label>License Number *</label>
                                        <input type="text" required placeholder="LIC-xxxxxx" value={doctorForm.license_number} onChange={(e) => setDoctorForm({...doctorForm, license_number: e.target.value})} />
                                    </div>
                                </div>
                                <div class="form-row">
                                    <div class="form-group">
                                        <label>Shift Start Time *</label>
                                        <input type="time" required value={doctorForm.shift_start} onChange={(e) => setDoctorForm({...doctorForm, shift_start: e.target.value})} />
                                    </div>
                                    <div class="form-group">
                                        <label>Shift End Time *</label>
                                        <input type="time" required value={doctorForm.shift_end} onChange={(e) => setDoctorForm({...doctorForm, shift_end: e.target.value})} />
                                    </div>
                                </div>
                                <div class="form-actions">
                                    <button type="button" class="btn btn-ghost" onClick={() => setModals(prev => ({ ...prev, doctor: false }))}>Cancel</button>
                                    <button type="submit" class="btn btn-primary">Save Doctor</button>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal: Book Appointment */}
            {modals.appointment && (
                <div class="modal-overlay" onClick={() => setModals(prev => ({ ...prev, appointment: false }))}>
                    <div class="modal-content" onClick={(e) => e.stopPropagation()}>
                        <div class="modal-header">
                            <h2>Book Appointment Slot</h2>
                            <button class="modal-close-btn" onClick={() => setModals(prev => ({ ...prev, appointment: false }))}><i class="fa-solid fa-xmark"></i></button>
                        </div>
                        <div class="modal-body">
                            {formAlert && <div class="alert-banner"><i class="fa-solid fa-circle-exclamation"></i> {formAlert}</div>}
                            <form class="modal-form" onSubmit={handleAddAppointment}>
                                <div class="form-group">
                                    <label>Select Patient *</label>
                                    <select required value={appForm.patient_id} onChange={(e) => setAppForm({...appForm, patient_id: e.target.value})}>
                                        <option value="" disabled>Select patient</option>
                                        {patients.map(p => (
                                            <option key={p.patient_id} value={p.patient_id}>{p.first_name} {p.last_name} (ID: #{p.patient_id})</option>
                                        ))}
                                    </select>
                                </div>
                                <div class="form-group">
                                    <label>Select Doctor *</label>
                                    <select required value={appForm.doctor_id} onChange={(e) => setAppForm({...appForm, doctor_id: e.target.value})}>
                                        <option value="" disabled>Select doctor</option>
                                        {doctors.filter(d => d.status === 'Active').map(d => (
                                            <option key={d.doctor_id} value={d.doctor_id}>Dr. {d.first_name} {d.last_name} ({d.specialization})</option>
                                        ))}
                                    </select>
                                </div>
                                <div class="form-row">
                                    <div class="form-group">
                                        <label>Appointment Date *</label>
                                        <input type="date" required value={appForm.appointment_date} onChange={(e) => setAppForm({...appForm, appointment_date: e.target.value})} />
                                    </div>
                                    <div class="form-group">
                                        <label>Start Time *</label>
                                        <input type="time" required value={appForm.start_time} onChange={(e) => setAppForm({...appForm, start_time: e.target.value})} />
                                    </div>
                                </div>
                                <div class="form-row">
                                    <div class="form-group">
                                        <label>End Time *</label>
                                        <input type="time" required value={appForm.end_time} onChange={(e) => setAppForm({...appForm, end_time: e.target.value})} />
                                    </div>
                                    <div class="form-group">
                                        <label>Notes</label>
                                        <input type="text" value={appForm.notes} onChange={(e) => setAppForm({...appForm, notes: e.target.value})} placeholder="Reason for visit" />
                                    </div>
                                </div>
                                <div class="form-actions">
                                    <button type="button" class="btn btn-ghost" onClick={() => setModals(prev => ({ ...prev, appointment: false }))}>Cancel</button>
                                    <button type="submit" class="btn btn-primary">Schedule Booking</button>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal: Admit Patient to Room */}
            {modals.room && (
                <div class="modal-overlay" onClick={() => setModals(prev => ({ ...prev, room: false }))}>
                    <div class="modal-content" onClick={(e) => e.stopPropagation()}>
                        <div class="modal-header">
                            <h2>Admit Patient to Room {roomAssignForm.room_number}</h2>
                            <button class="modal-close-btn" onClick={() => setModals(prev => ({ ...prev, room: false }))}><i class="fa-solid fa-xmark"></i></button>
                        </div>
                        <div class="modal-body">
                            <form class="modal-form" onSubmit={handleAdmitPatient}>
                                <div class="form-group">
                                    <label>Select Patient to Admit *</label>
                                    <select required value={roomAssignForm.patient_id} onChange={(e) => setRoomAssignForm({...roomAssignForm, patient_id: e.target.value})}>
                                        <option value="" disabled>Select patient</option>
                                        {patients.map(p => (
                                            <option key={p.patient_id} value={p.patient_id}>{p.first_name} {p.last_name} (ID: #{p.patient_id})</option>
                                        ))}
                                    </select>
                                </div>
                                <div class="form-actions">
                                    <button type="button" class="btn btn-ghost" onClick={() => setModals(prev => ({ ...prev, room: false }))}>Cancel</button>
                                    <button type="submit" class="btn btn-primary">Admit Patient</button>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal: Generate Billing Invoice */}
            {modals.bill && (
                <div class="modal-overlay" onClick={() => setModals(prev => ({ ...prev, bill: false }))}>
                    <div class="modal-content" onClick={(e) => e.stopPropagation()}>
                        <div class="modal-header">
                            <h2>Generate Bill & Invoice</h2>
                            <button class="modal-close-btn" onClick={() => setModals(prev => ({ ...prev, bill: false }))}><i class="fa-solid fa-xmark"></i></button>
                        </div>
                        <div class="modal-body">
                            <form class="modal-form" onSubmit={handleAddBill}>
                                <div class="form-group">
                                    <label>Select Patient *</label>
                                    <select required value={billForm.patient_id} onChange={(e) => setBillForm({...billForm, patient_id: e.target.value})}>
                                        <option value="" disabled>Select patient</option>
                                        {patients.map(p => (
                                            <option key={p.patient_id} value={p.patient_id}>{p.first_name} {p.last_name} (ID: #{p.patient_id})</option>
                                        ))}
                                    </select>
                                </div>
                                <div class="form-row">
                                    <div class="form-group">
                                        <label>Linked Appointment (Optional)</label>
                                        <select value={billForm.appointment_id} onChange={(e) => setBillForm({...billForm, appointment_id: e.target.value})}>
                                            <option value="">None</option>
                                            {appointments.filter(a => a.patient_id === parseInt(billForm.patient_id)).map(a => (
                                                <option key={a.appointment_id} value={a.appointment_id}>App #{a.appointment_id} ({a.appointment_date} with Dr. {a.doctor_name})</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div class="form-group">
                                        <label>Linked Room (Optional)</label>
                                        <select value={billForm.room_id} onChange={(e) => setBillForm({...billForm, room_id: e.target.value})}>
                                            <option value="">None</option>
                                            {rooms.filter(r => r.patient_id === parseInt(billForm.patient_id)).map(r => (
                                                <option key={r.room_id} value={r.room_id}>Room {r.room_number} ({r.room_type})</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                                <div class="form-row">
                                    <div class="form-group">
                                        <label>Base Total Amount (₹) *</label>
                                        <input type="number" required placeholder="0.00" value={billForm.total_amount} onChange={(e) => setBillForm({...billForm, total_amount: e.target.value})} />
                                    </div>
                                    <div class="form-group">
                                        <label>Discount (%)</label>
                                        <input type="number" min="0" max="100" value={billForm.discount} onChange={(e) => setBillForm({...billForm, discount: e.target.value})} />
                                    </div>
                                </div>
                                <div class="form-row">
                                    <div class="form-group">
                                        <label>Tax Rate (%)</label>
                                        <input type="number" min="0" max="100" value={billForm.tax_rate} onChange={(e) => setBillForm({...billForm, tax_rate: e.target.value})} />
                                    </div>
                                    <div class="form-group">
                                        <label>Payment Method *</label>
                                        <select value={billForm.payment_method} onChange={(e) => setBillForm({...billForm, payment_method: e.target.value})}>
                                            <option value="UPI">UPI</option>
                                            <option value="Card">Card</option>
                                            <option value="Cash">Cash</option>
                                            <option value="Online">Online</option>
                                        </select>
                                    </div>
                                </div>
                                <div class="form-row">
                                    <div class="form-group">
                                        <label>Invoice Date *</label>
                                        <input type="date" required value={billForm.bill_date} onChange={(e) => setBillForm({...billForm, bill_date: e.target.value})} />
                                    </div>
                                    <div class="form-group">
                                        <label>Billing Status *</label>
                                        <select value={billForm.status} onChange={(e) => setBillForm({...billForm, status: e.target.value})}>
                                            <option value="Pending">Pending</option>
                                            <option value="Paid">Paid</option>
                                        </select>
                                    </div>
                                </div>
                                <div class="form-actions">
                                    <button type="button" class="btn btn-ghost" onClick={() => setModals(prev => ({ ...prev, bill: false }))}>Cancel</button>
                                    <button type="submit" class="btn btn-primary">Generate Bill</button>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            )}

            {/* Toasts list */}
            <div class="toast-container">
                {toasts.map(t => (
                    <div key={t.id} class={`toast ${t.type}`}>
                        <i class={`fa-solid ${t.type === 'success' ? 'fa-circle-check' : 'fa-circle-exclamation'}`}></i>
                        <span>{t.message}</span>
                    </div>
                ))}
            </div>
        </div>
    );
}

export default App;
