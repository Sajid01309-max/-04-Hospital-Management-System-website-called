/* ==========================================================================
   CarePro Hospital Management System — Vanilla JavaScript Application
   All records persist in browser LocalStorage (no backend required).
   ========================================================================== */

(function () {
  "use strict";

  /* ========================================================================
     1. CONSTANTS & CONFIGURATION
     ======================================================================== */

  const STORAGE_KEY = "carepro_hms_data_v1";

  const DEPARTMENTS = [
    "General Medicine",
    "Cardiology",
    "Orthopedics",
    "Pediatrics",
    "Gynecology",
    "Neurology",
    "Dermatology",
    "ENT",
    "Eye",
  ];

  const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

  const TIME_SLOTS = [
    "09:00",
    "09:30",
    "10:00",
    "10:30",
    "11:00",
    "11:30",
    "12:00",
    "14:00",
    "14:30",
    "15:00",
    "15:30",
    "16:00",
    "16:30",
    "17:00",
  ];

  const VIEW_META = {
    dashboard: {
      title: "Dashboard",
      subtitle: "Hospital overview and today's schedule",
    },
    doctors: {
      title: "Doctors",
      subtitle: "Manage physicians, departments, and consultation fees",
    },
    patients: {
      title: "Patients",
      subtitle: "Register and maintain patient profiles",
    },
    appointments: {
      title: "Appointments",
      subtitle: "Book time slots and track consultation status",
    },
  };

  const BD_PHONE_REGEX = /^01\d{9}$/;

  const WEEKDAYS = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ];

  const MONTHS = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];

  const SHORT_MONTHS = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];

  /* Application UI state */
  const uiState = {
    activeView: "dashboard",
    doctorSearch: "",
    patientSearch: "",
    filterDate: "",
    filterStatus: "All",
    confirmCallback: null,
    lastFocusedEl: null,
  };

  /* In-memory cache synced with LocalStorage */
  let db = {
    doctors: [],
    patients: [],
    appointments: [],
  };

  /* ========================================================================
     2. UTILITIES & FORMATTERS
     ======================================================================== */

  /** Escapes user-supplied text before inserting into HTML to prevent XSS. */
  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /** Generates a unique record ID without external libraries. */
  function generateId(prefix) {
    return (
      prefix +
      "-" +
      Date.now().toString(36) +
      "-" +
      Math.random().toString(36).slice(2, 7)
    );
  }

  /** Returns a local calendar YYYY-MM-DD string (avoids UTC offset shifts). */
  function toLocalISODate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  /** Returns today's date in local YYYY-MM-DD format. */
  function getTodayISO() {
    return toLocalISODate(new Date());
  }

  /** Returns a local YYYY-MM-DD date shifted by the given number of days. */
  function addDaysISO(daysOffset) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + daysOffset);
    return toLocalISODate(d);
  }

  /** Formats today's full header date (e.g., "Wednesday, 23 December 2026"). */
  function formatHeaderDate(date) {
    return `${WEEKDAYS[date.getDay()]}, ${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
  }

  /** Formats an ISO date string for table display (e.g., "23 Dec 2026"). */
  function formatShortDate(isoDate) {
    if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return "—";
    const [year, month, day] = isoDate.split("-").map(Number);
    return `${String(day).padStart(2, "0")} ${SHORT_MONTHS[month - 1]} ${year}`;
  }

  /** Formats consultation fee in Bangladeshi Taka (e.g., "৳ 800", "৳ 1,200"). */
  function formatMoney(amount) {
    const num = Number(amount);
    if (!Number.isFinite(num)) return "৳ 0";
    return `৳ ${num.toLocaleString("en-US")}`;
  }

  /** Calculates completed age in full years from YYYY-MM-DD date of birth. */
  function calculateAge(dobISO) {
    if (!dobISO || !/^\d{4}-\d{2}-\d{2}$/.test(dobISO)) return "—";
    const [birthYear, birthMonth, birthDay] = dobISO.split("-").map(Number);
    const today = new Date();
    let age = today.getFullYear() - birthYear;
    const monthDiff = today.getMonth() + 1 - birthMonth;
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDay)) {
      age -= 1;
    }
    return age >= 0 ? `${age} yrs` : "—";
  }

  /** Validates optional Bangladeshi mobile numbers (11 digits starting with 01). */
  function isValidBangladeshiPhone(phone) {
    if (!phone) return true;
    return BD_PHONE_REGEX.test(phone);
  }

  /** Renders a reusable status badge HTML string. */
  function renderStatusBadge(status) {
    const safeStatus = escapeHtml(status);
    let cls = "status-scheduled";
    if (status === "Completed") cls = "status-completed";
    else if (status === "Cancelled") cls = "status-cancelled";
    return `<span class="badge ${cls}">${safeStatus}</span>`;
  }

  /** Renders a reusable coloured blood group badge HTML string. */
  function renderBloodBadge(bloodGroup) {
    if (!bloodGroup) {
      return `<span class="badge blood-none">—</span>`;
    }
    let cls = "blood-none";
    if (bloodGroup.startsWith("AB")) cls = "blood-ab";
    else if (bloodGroup.startsWith("A")) cls = "blood-a";
    else if (bloodGroup.startsWith("B")) cls = "blood-b";
    else if (bloodGroup.startsWith("O")) cls = "blood-o";
    return `<span class="badge ${cls}">${escapeHtml(bloodGroup)}</span>`;
  }

  /** Renders a reusable empty-state table row. */
  function renderEmptyRow(colspan, title, description) {
    return `
      <tr>
        <td colspan="${colspan}" class="empty-cell">
          <div class="empty-state">
            <span class="empty-state-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                <rect x="4" y="4" width="16" height="16" rx="3" />
                <path d="M9 10h6M9 14h4" stroke-linecap="round" />
              </svg>
            </span>
            <p class="empty-state-title">${escapeHtml(title)}</p>
            <p class="empty-state-text">${escapeHtml(description)}</p>
          </div>
        </td>
      </tr>
    `;
  }

  /** Returns a doctor object by ID, or undefined. */
  function getDoctorById(doctorId) {
    return db.doctors.find((d) => d.id === doctorId);
  }

  /** Returns a patient object by ID, or undefined. */
  function getPatientById(patientId) {
    return db.patients.find((p) => p.id === patientId);
  }

  /* ========================================================================
     3. DATA LAYER (LOCALSTORAGE & SAMPLE SEED)
     ======================================================================== */

  /** Creates fresh sample records with dates generated relative to today. */
  function createSampleData() {
    const today = getTodayISO();
    const tomorrow = addDaysISO(1);
    const inTwoDays = addDaysISO(2);
    const inThreeDays = addDaysISO(3);

    const doctors = [
      {
        id: "doc-1",
        name: "Dr. Farhana Rahman",
        department: "Cardiology",
        fee: 1200,
        phone: "01711223344",
      },
      {
        id: "doc-2",
        name: "Dr. Mahmudul Hasan",
        department: "General Medicine",
        fee: 800,
        phone: "01819334455",
      },
      {
        id: "doc-3",
        name: "Dr. Nusrat Jahan",
        department: "Pediatrics",
        fee: 900,
        phone: "01911445566",
      },
      {
        id: "doc-4",
        name: "Dr. Tanvir Ahmed",
        department: "Orthopedics",
        fee: 1000,
        phone: "01611556677",
      },
    ];

    const patients = [
      {
        id: "pat-1",
        patientId: "P-1001",
        name: "Rafiqul Islam",
        gender: "Male",
        dob: "1984-04-12",
        bloodGroup: "O+",
        phone: "01712345678",
        address: "Dhanmondi, Dhaka",
      },
      {
        id: "pat-2",
        patientId: "P-1002",
        name: "Sadia Afrin",
        gender: "Female",
        dob: "1996-09-25",
        bloodGroup: "A+",
        phone: "01812345679",
        address: "Uttara Sector 7, Dhaka",
      },
      {
        id: "pat-3",
        patientId: "P-1003",
        name: "Tariqul Karim",
        gender: "Male",
        dob: "2018-02-14",
        bloodGroup: "B+",
        phone: "01912345680",
        address: "Mirpur 10, Dhaka",
      },
      {
        id: "pat-4",
        patientId: "P-1004",
        name: "Mehedi Hasan",
        gender: "Male",
        dob: "1971-11-03",
        bloodGroup: "AB-",
        phone: "01612345681",
        address: "Banani, Dhaka",
      },
    ];

    /* 5 sample appointments: 2 today (1 Completed, 1 Scheduled), 2 future Scheduled, 1 Cancelled */
    const appointments = [
      {
        id: "apt-1",
        patientId: "pat-1",
        doctorId: "doc-2",
        date: today,
        time: "09:30",
        fee: 800,
        status: "Completed",
      },
      {
        id: "apt-2",
        patientId: "pat-2",
        doctorId: "doc-1",
        date: today,
        time: "11:00",
        fee: 1200,
        status: "Scheduled",
      },
      {
        id: "apt-3",
        patientId: "pat-3",
        doctorId: "doc-3",
        date: tomorrow,
        time: "10:00",
        fee: 900,
        status: "Scheduled",
      },
      {
        id: "apt-4",
        patientId: "pat-4",
        doctorId: "doc-1",
        date: inTwoDays,
        time: "14:30",
        fee: 1200,
        status: "Cancelled",
      },
      {
        id: "apt-5",
        patientId: "pat-4",
        doctorId: "doc-4",
        date: inThreeDays,
        time: "15:00",
        fee: 1000,
        status: "Scheduled",
      },
    ];

    return { doctors, patients, appointments };
  }

  /** Reads stored state from LocalStorage, falling back to sample data if absent/invalid. */
  function readFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (
        !parsed ||
        !Array.isArray(parsed.doctors) ||
        !Array.isArray(parsed.patients) ||
        !Array.isArray(parsed.appointments)
      ) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  /** Persists current database object into LocalStorage. */
  function saveToStorage(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return true;
    } catch {
      showToast(
        "Unable to save data. Browser storage may be full or disabled.",
        "error"
      );
      return false;
    }
  }

  /** Loads state from LocalStorage, seeding sample records on first visit. */
  function loadData() {
    const existing = readFromStorage();
    if (existing) {
      db = existing;
    } else {
      db = createSampleData();
      saveToStorage(db);
    }
  }

  /** Re-syncs in-memory state from LocalStorage before enforcing booking conflict rules. */
  function syncFromStorage() {
    const latest = readFromStorage();
    if (latest) {
      db = latest;
    }
  }

  /** Restores sample records and saves immediately to LocalStorage. */
  function resetSampleData() {
    db = createSampleData();
    saveToStorage(db);
    uiState.doctorSearch = "";
    uiState.patientSearch = "";
    uiState.filterDate = "";
    uiState.filterStatus = "All";

    const docSearch = document.getElementById("doctorSearchInput");
    const patSearch = document.getElementById("patientSearchInput");
    const filterDate = document.getElementById("filterDate");
    const filterStatus = document.getElementById("filterStatus");
    if (docSearch) docSearch.value = "";
    if (patSearch) patSearch.value = "";
    if (filterDate) filterDate.value = "";
    if (filterStatus) filterStatus.value = "All";

    renderAll();
    showToast("Sample data has been restored.", "success");
  }

  /* ========================================================================
     4. BUSINESS RULES
     ======================================================================== */

  /**
   * Returns booked time slots for a specific doctor on a specific date.
   * Rule: Cancelled appointments DO NOT block a time slot; Scheduled and
   * Completed appointments DO block that slot from being double-booked.
   */
  function getBookedSlots(doctorId, dateISO, appointmentsList) {
    const list = appointmentsList || db.appointments;
    const booked = new Set();
    if (!doctorId || !dateISO) return booked;
    for (const apt of list) {
      if (
        apt.doctorId === doctorId &&
        apt.date === dateISO &&
        apt.status !== "Cancelled"
      ) {
        booked.add(apt.time);
      }
    }
    return booked;
  }

  /** Checks whether a specific doctor/date/time slot is currently free. */
  function isSlotAvailable(doctorId, dateISO, time, appointmentsList) {
    return !getBookedSlots(doctorId, dateISO, appointmentsList).has(time);
  }

  /** Validates doctor form inputs and returns an array of error messages. */
  function validateDoctorInput({ name, department, feeRaw, phone }) {
    const errors = [];
    if (!name || name.length < 3) {
      errors.push("Doctor name is required and must be at least 3 characters.");
    }
    if (!department || !DEPARTMENTS.includes(department)) {
      errors.push("Please select a valid department.");
    }
    const fee = Number(feeRaw);
    if (feeRaw === "" || !Number.isFinite(fee) || fee < 0 || fee > 10000) {
      errors.push("Consultation fee must be a number from 0 to 10000.");
    }
    if (!isValidBangladeshiPhone(phone)) {
      errors.push(
        "Phone number must be an 11-digit Bangladeshi mobile number starting with 01."
      );
    }
    return errors;
  }

  /** Validates patient form inputs including case-insensitive unique Patient ID. */
  function validatePatientInput({
    internalId,
    patientId,
    name,
    gender,
    dob,
    bloodGroup,
    phone,
  }) {
    const errors = [];
    const normalizedId = patientId.trim().toLowerCase();

    if (!patientId.trim()) {
      errors.push("Patient ID is required.");
    } else {
      const duplicate = db.patients.find(
        (p) =>
          p.id !== internalId &&
          p.patientId.trim().toLowerCase() === normalizedId
      );
      if (duplicate) {
        errors.push("This Patient ID is already registered.");
      }
    }

    if (!name.trim()) {
      errors.push("Full name is required.");
    }

    if (!["Male", "Female", "Other"].includes(gender)) {
      errors.push("Please select a gender.");
    }

    if (!dob) {
      errors.push("Date of birth is required.");
    } else if (dob > getTodayISO()) {
      errors.push("Date of birth cannot be in the future.");
    }

    if (bloodGroup && !BLOOD_GROUPS.includes(bloodGroup)) {
      errors.push("Please select a valid blood group.");
    }

    if (!isValidBangladeshiPhone(phone)) {
      errors.push(
        "Phone number must be an 11-digit Bangladeshi mobile number starting with 01."
      );
    }

    return errors;
  }

  /**
   * Rule: A doctor who has ANY Scheduled appointment cannot be deleted.
   * Returns count of blocking Scheduled appointments.
   */
  function countDoctorScheduledAppointments(doctorId) {
    return db.appointments.filter(
      (a) => a.doctorId === doctorId && a.status === "Scheduled"
    ).length;
  }

  /** Returns total appointment count for a doctor (all statuses). */
  function countDoctorAllAppointments(doctorId) {
    return db.appointments.filter((a) => a.doctorId === doctorId).length;
  }

  /** Returns total appointment count linked to a patient (for cascade delete prompt). */
  function countPatientAppointments(patientInternalId) {
    return db.appointments.filter((a) => a.patientId === patientInternalId)
      .length;
  }

  /** Attempts to book an appointment with a fresh conflict check against LocalStorage. */
  function bookAppointment({ patientId, doctorId, date, time }) {
    syncFromStorage();

    if (!patientId) return { ok: false, error: "Please select a patient." };
    if (!doctorId) return { ok: false, error: "Please select a doctor." };
    if (!date) return { ok: false, error: "Please choose an appointment date." };
    if (date < getTodayISO()) {
      return { ok: false, error: "Appointment date cannot be in the past." };
    }
    if (!time || !TIME_SLOTS.includes(time)) {
      return { ok: false, error: "Please choose a valid time slot." };
    }

    const doctor = getDoctorById(doctorId);
    const patient = getPatientById(patientId);
    if (!doctor) return { ok: false, error: "Selected doctor was not found." };
    if (!patient) return { ok: false, error: "Selected patient was not found." };

    /* Double-booking guard: check latest saved appointments before creating */
    if (!isSlotAvailable(doctorId, date, time, db.appointments)) {
      return {
        ok: false,
        conflict: true,
        error: `That time slot (${time}) for ${doctor.name} on ${formatShortDate(date)} is already booked. Available slots have been refreshed.`,
      };
    }

    const newAppointment = {
      id: generateId("apt"),
      patientId,
      doctorId,
      date,
      time,
      fee: Number(doctor.fee) || 0,
      status: "Scheduled",
    };

    db.appointments.push(newAppointment);
    saveToStorage(db);
    return { ok: true, appointment: newAppointment };
  }

  /**
   * Rule: Completing a future-dated appointment is NOT allowed.
   * Only Scheduled appointments on today's date (or earlier) can be completed.
   */
  function completeAppointment(appointmentId) {
    syncFromStorage();
    const apt = db.appointments.find((a) => a.id === appointmentId);
    if (!apt) return { ok: false, error: "Appointment not found." };
    if (apt.status !== "Scheduled") {
      return { ok: false, error: "Only Scheduled appointments can be completed." };
    }
    if (apt.date > getTodayISO()) {
      return {
        ok: false,
        error: "Future appointments cannot be marked as completed before their date.",
      };
    }

    apt.status = "Completed";
    saveToStorage(db);
    return { ok: true };
  }

  /** Cancels a Scheduled appointment, freeing its time slot immediately. */
  function cancelAppointment(appointmentId) {
    syncFromStorage();
    const apt = db.appointments.find((a) => a.id === appointmentId);
    if (!apt) return { ok: false, error: "Appointment not found." };
    if (apt.status !== "Scheduled") {
      return { ok: false, error: "Only Scheduled appointments can be cancelled." };
    }

    apt.status = "Cancelled";
    saveToStorage(db);
    return { ok: true };
  }

  /** Deletes a single appointment record. */
  function deleteAppointment(appointmentId) {
    db.appointments = db.appointments.filter((a) => a.id !== appointmentId);
    saveToStorage(db);
  }

  /** Deletes a doctor only if they have zero Scheduled appointments. */
  function deleteDoctor(doctorId) {
    const scheduledCount = countDoctorScheduledAppointments(doctorId);
    if (scheduledCount > 0) {
      return {
        ok: false,
        error: `This doctor has ${scheduledCount} scheduled appointment${scheduledCount > 1 ? "s" : ""}. Complete or cancel those appointments first.`,
      };
    }
    db.doctors = db.doctors.filter((d) => d.id !== doctorId);
    saveToStorage(db);
    return { ok: true };
  }

  /** Deletes a patient AND cascades removal of all their appointments. */
  function deletePatientCascade(patientInternalId) {
    const removedAppts = countPatientAppointments(patientInternalId);
    db.patients = db.patients.filter((p) => p.id !== patientInternalId);
    db.appointments = db.appointments.filter(
      (a) => a.patientId !== patientInternalId
    );
    saveToStorage(db);
    return removedAppts;
  }

  /* ========================================================================
     5. RENDERING
     ======================================================================== */

  /** Switches active navigation tab and updates header title/subtitle. */
  function setActiveView(viewName) {
    if (!VIEW_META[viewName]) return;
    uiState.activeView = viewName;

    document.querySelectorAll(".view").forEach((section) => {
      const isTarget = section.id === `view-${viewName}`;
      section.hidden = !isTarget;
      section.classList.toggle("active", isTarget);
    });

    document.querySelectorAll(".nav-item").forEach((btn) => {
      const isActive = btn.dataset.view === viewName;
      btn.classList.toggle("active", isActive);
      if (isActive) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    });

    document.getElementById("pageTitle").textContent = VIEW_META[viewName].title;
    document.getElementById("pageSubtitle").textContent =
      VIEW_META[viewName].subtitle;

    renderAll();
    closeMobileSidebar();
  }

  /** Renders all dynamic sections of the app. */
  function renderAll() {
    document.getElementById("todayDateLabel").textContent = formatHeaderDate(
      new Date()
    );
    renderDashboard();
    renderDoctorsTable();
    renderPatientsTable();
    renderBookingDropdowns();
    renderAppointmentsTable();
  }

  /** Renders Dashboard KPI stat cards and Today's Appointments table. */
  function renderDashboard() {
    const today = getTodayISO();
    const todayAppts = db.appointments
      .filter((a) => a.date === today)
      .sort((a, b) => a.time.localeCompare(b.time));

    const scheduledCount = db.appointments.filter(
      (a) => a.status === "Scheduled"
    ).length;
    const completedCount = db.appointments.filter(
      (a) => a.status === "Completed"
    ).length;

    const stats = [
      {
        label: "Total Patients",
        value: db.patients.length,
        cls: "stat-patients",
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 20v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
      },
      {
        label: "Total Doctors",
        value: db.doctors.length,
        cls: "stat-doctors",
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 3v5a4 4 0 0 0 8 0V3"/><path d="M10 12v3a5 5 0 0 0 10 0v-2"/><circle cx="20" cy="11" r="2"/></svg>`,
      },
      {
        label: "Today's Appointments",
        value: todayAppts.length,
        cls: "stat-today",
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>`,
      },
      {
        label: "Upcoming (Scheduled)",
        value: scheduledCount,
        cls: "stat-upcoming",
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2" stroke-linecap="round"/></svg>`,
      },
      {
        label: "Completed",
        value: completedCount,
        cls: "stat-completed",
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.3 2.3 4.7-5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
      },
    ];

    document.getElementById("statsGrid").innerHTML = stats
      .map(
        (s) => `
          <div class="stat-card ${s.cls}">
            <div class="stat-top">
              <span class="stat-label">${escapeHtml(s.label)}</span>
              <span class="stat-icon" aria-hidden="true">${s.icon}</span>
            </div>
            <div class="stat-value">${s.value}</div>
          </div>
        `
      )
      .join("");

    const tbody = document.getElementById("todayAppointmentsBody");
    if (todayAppts.length === 0) {
      tbody.innerHTML = renderEmptyRow(
        5,
        "No appointments scheduled for today",
        "Enjoy the calm schedule, or book a consultation from the Appointments tab."
      );
      return;
    }

    tbody.innerHTML = todayAppts
      .map((apt) => {
        const patient = getPatientById(apt.patientId);
        const doctor = getDoctorById(apt.doctorId);
        return `
          <tr>
            <td class="tabular cell-primary">${escapeHtml(apt.time)}</td>
            <td>${escapeHtml(patient ? patient.name : "Unknown Patient")}</td>
            <td>${escapeHtml(doctor ? doctor.name : "Removed Doctor")}</td>
            <td>${escapeHtml(doctor ? doctor.department : "—")}</td>
            <td>${renderStatusBadge(apt.status)}</td>
          </tr>
        `;
      })
      .join("");
  }

  /** Renders Doctors table filtered by live search query. */
  function renderDoctorsTable() {
    const query = uiState.doctorSearch.trim().toLowerCase();
    const filtered = db.doctors.filter((doc) => {
      if (!query) return true;
      return (
        doc.name.toLowerCase().includes(query) ||
        doc.department.toLowerCase().includes(query) ||
        (doc.phone || "").toLowerCase().includes(query)
      );
    });

    const tbody = document.getElementById("doctorsTableBody");
    if (filtered.length === 0) {
      tbody.innerHTML = renderEmptyRow(
        6,
        query ? "No doctors match your search" : "No doctors added yet",
        query
          ? "Try searching with a different name, department, or phone number."
          : 'Click "+ Add Doctor" to add your first physician.'
      );
      return;
    }

    tbody.innerHTML = filtered
      .map((doc) => {
        const apptCount = countDoctorAllAppointments(doc.id);
        return `
          <tr>
            <td class="cell-primary">${escapeHtml(doc.name)}</td>
            <td>${escapeHtml(doc.department)}</td>
            <td class="tabular">${escapeHtml(doc.phone || "—")}</td>
            <td class="num-col">${escapeHtml(formatMoney(doc.fee))}</td>
            <td class="num-col">${apptCount}</td>
            <td class="actions-col">
              <div class="row-actions">
                <button
                  type="button"
                  class="btn btn-secondary btn-xs"
                  data-action="edit-doctor"
                  data-id="${escapeHtml(doc.id)}"
                  aria-label="Edit ${escapeHtml(doc.name)}"
                >Edit</button>
                <button
                  type="button"
                  class="btn btn-danger-soft btn-xs"
                  data-action="delete-doctor"
                  data-id="${escapeHtml(doc.id)}"
                  aria-label="Delete ${escapeHtml(doc.name)}"
                >Delete</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  /** Renders Patients table filtered by live search query. */
  function renderPatientsTable() {
    const query = uiState.patientSearch.trim().toLowerCase();
    const filtered = db.patients.filter((pat) => {
      if (!query) return true;
      return (
        pat.name.toLowerCase().includes(query) ||
        pat.patientId.toLowerCase().includes(query) ||
        (pat.phone || "").toLowerCase().includes(query)
      );
    });

    const tbody = document.getElementById("patientsTableBody");
    if (filtered.length === 0) {
      tbody.innerHTML = renderEmptyRow(
        7,
        query ? "No patients match your search" : "No patients registered yet",
        query
          ? "Try a different patient name, Patient ID, or phone number."
          : 'Click "+ Register Patient" to add a new patient record.'
      );
      return;
    }

    tbody.innerHTML = filtered
      .map(
        (pat) => `
          <tr>
            <td class="tabular cell-primary">${escapeHtml(pat.patientId)}</td>
            <td>
              <div class="cell-primary">${escapeHtml(pat.name)}</div>
              ${pat.address ? `<div class="cell-muted">${escapeHtml(pat.address)}</div>` : ""}
            </td>
            <td class="num-col">${escapeHtml(calculateAge(pat.dob))}</td>
            <td>${escapeHtml(pat.gender)}</td>
            <td>${renderBloodBadge(pat.bloodGroup)}</td>
            <td class="tabular">${escapeHtml(pat.phone || "—")}</td>
            <td class="actions-col">
              <div class="row-actions">
                <button
                  type="button"
                  class="btn btn-secondary btn-xs"
                  data-action="edit-patient"
                  data-id="${escapeHtml(pat.id)}"
                  aria-label="Edit ${escapeHtml(pat.name)}"
                >Edit</button>
                <button
                  type="button"
                  class="btn btn-danger-soft btn-xs"
                  data-action="delete-patient"
                  data-id="${escapeHtml(pat.id)}"
                  aria-label="Delete ${escapeHtml(pat.name)}"
                >Delete</button>
              </div>
            </td>
          </tr>
        `
      )
      .join("");
  }

  /** Populates appointment booking dropdowns while preserving current selections. */
  function renderBookingDropdowns() {
    const patientSelect = document.getElementById("apptPatient");
    const doctorSelect = document.getElementById("apptDoctor");
    const dateInput = document.getElementById("apptDate");

    const prevPatient = patientSelect.value;
    const prevDoctor = doctorSelect.value;

    const today = getTodayISO();
    dateInput.min = today;
    if (!dateInput.value || dateInput.value < today) {
      dateInput.value = today;
    }

    patientSelect.innerHTML =
      `<option value="">Select patient</option>` +
      db.patients
        .map(
          (p) =>
            `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${escapeHtml(p.patientId)})</option>`
        )
        .join("");

    doctorSelect.innerHTML =
      `<option value="">Select doctor</option>` +
      db.doctors
        .map(
          (d) =>
            `<option value="${escapeHtml(d.id)}">${escapeHtml(d.name)} — ${escapeHtml(d.department)}</option>`
        )
        .join("");

    if (db.patients.some((p) => p.id === prevPatient)) {
      patientSelect.value = prevPatient;
    }
    if (db.doctors.some((d) => d.id === prevDoctor)) {
      doctorSelect.value = prevDoctor;
    }

    refreshBookingFeeNote();
    refreshTimeSlots();
  }

  /** Updates consultation fee note underneath the booking form. */
  function refreshBookingFeeNote() {
    const doctorId = document.getElementById("apptDoctor").value;
    const feeNote = document.getElementById("bookingFeeNote");
    const doctor = getDoctorById(doctorId);

    if (!doctor) {
      feeNote.textContent = "Select a doctor to view consultation fee";
      feeNote.classList.add("muted");
      return;
    }

    feeNote.textContent = `Fee: ${formatMoney(doctor.fee)}`;
    feeNote.classList.remove("muted");
  }

  /** Refreshes available time slots, disabling booked slots for chosen doctor & date. */
  function refreshTimeSlots() {
    const doctorId = document.getElementById("apptDoctor").value;
    const dateISO = document.getElementById("apptDate").value;
    const timeSelect = document.getElementById("apptTime");
    const prevTime = timeSelect.value;

    const booked = getBookedSlots(doctorId, dateISO, db.appointments);

    timeSelect.innerHTML =
      `<option value="">Select time slot</option>` +
      TIME_SLOTS.map((slot) => {
        const isTaken = booked.has(slot);
        const label = isTaken ? `${slot} (booked)` : slot;
        return `<option value="${escapeHtml(slot)}" ${isTaken ? "disabled" : ""}>${escapeHtml(label)}</option>`;
      }).join("");

    if (prevTime && !booked.has(prevTime)) {
      timeSelect.value = prevTime;
    } else {
      timeSelect.value = "";
    }
  }

  /** Renders Appointments table filtered by date and status. */
  function renderAppointmentsTable() {
    const filtered = db.appointments
      .filter((apt) => {
        if (uiState.filterDate && apt.date !== uiState.filterDate) return false;
        if (
          uiState.filterStatus !== "All" &&
          apt.status !== uiState.filterStatus
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dateCompare = a.date.localeCompare(b.date);
        return dateCompare !== 0 ? dateCompare : a.time.localeCompare(b.time);
      });

    const tbody = document.getElementById("appointmentsTableBody");
    if (filtered.length === 0) {
      const hasFilters =
        Boolean(uiState.filterDate) || uiState.filterStatus !== "All";
      tbody.innerHTML = renderEmptyRow(
        7,
        hasFilters ? "No appointments match your filters" : "No appointments yet",
        hasFilters
          ? 'Click "Clear filters" to view all scheduled, completed, and cancelled appointments.'
          : "Use the booking form above to schedule your first appointment."
      );
      return;
    }

    tbody.innerHTML = filtered
      .map((apt) => {
        const patient = getPatientById(apt.patientId);
        const doctor = getDoctorById(apt.doctorId);
        const feeValue =
          apt.fee !== undefined ? apt.fee : doctor ? doctor.fee : 0;
        const isScheduled = apt.status === "Scheduled";
        const patientLabel = patient ? patient.name : "Unknown Patient";

        return `
          <tr>
            <td class="tabular">${escapeHtml(formatShortDate(apt.date))}</td>
            <td class="tabular cell-primary">${escapeHtml(apt.time)}</td>
            <td>${escapeHtml(patientLabel)}</td>
            <td>
              <div>${escapeHtml(doctor ? doctor.name : "Removed Doctor")}</div>
              ${doctor ? `<div class="cell-muted">${escapeHtml(doctor.department)}</div>` : ""}
            </td>
            <td class="num-col">${escapeHtml(formatMoney(feeValue))}</td>
            <td>${renderStatusBadge(apt.status)}</td>
            <td class="actions-col">
              <div class="row-actions">
                ${
                  isScheduled
                    ? `
                      <button
                        type="button"
                        class="btn btn-success-soft btn-xs"
                        data-action="complete-appointment"
                        data-id="${escapeHtml(apt.id)}"
                        aria-label="Complete appointment for ${escapeHtml(patientLabel)} on ${escapeHtml(apt.date)} at ${escapeHtml(apt.time)}"
                      >Complete</button>
                      <button
                        type="button"
                        class="btn btn-secondary btn-xs"
                        data-action="cancel-appointment"
                        data-id="${escapeHtml(apt.id)}"
                        aria-label="Cancel appointment for ${escapeHtml(patientLabel)} on ${escapeHtml(apt.date)} at ${escapeHtml(apt.time)}"
                      >Cancel</button>
                    `
                    : ""
                }
                <button
                  type="button"
                  class="btn btn-danger-soft btn-xs"
                  data-action="delete-appointment"
                  data-id="${escapeHtml(apt.id)}"
                  aria-label="Delete appointment for ${escapeHtml(patientLabel)} on ${escapeHtml(apt.date)} at ${escapeHtml(apt.time)}"
                >Delete</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  /* ========================================================================
     6. FORMS, MODALS & NOTIFICATIONS
     ======================================================================== */

  /** Populates static option lists for Department and Blood Group dropdowns. */
  function populateStaticSelects() {
    const deptSelect = document.getElementById("doctorDepartment");
    deptSelect.innerHTML =
      `<option value="">Select department</option>` +
      DEPARTMENTS.map(
        (dept) => `<option value="${escapeHtml(dept)}">${escapeHtml(dept)}</option>`
      ).join("");

    const bloodSelect = document.getElementById("patientBloodGroup");
    bloodSelect.innerHTML =
      `<option value="">Unknown / Not set</option>` +
      BLOOD_GROUPS.map(
        (bg) => `<option value="${escapeHtml(bg)}">${escapeHtml(bg)}</option>`
      ).join("");
  }

  /** Renders inline validation error list below a modal form. */
  function showFormErrors(containerId, errors) {
    const el = document.getElementById(containerId);
    if (!errors || errors.length === 0) {
      el.hidden = true;
      el.innerHTML = "";
      return;
    }
    el.hidden = false;
    el.innerHTML = `<ul>${errors.map((e) => `<li>${escapeHtml(e)}</li>`).join("")}</ul>`;
  }

  /** Opens a modal dialog by ID and moves keyboard focus inside. */
  function openModal(modalId) {
    uiState.lastFocusedEl = document.activeElement;
    const modal = document.getElementById(modalId);
    modal.hidden = false;
    const focusTarget = modal.querySelector(
      "input:not([type='hidden']), select, button.btn-danger, button.btn-primary"
    );
    if (focusTarget) focusTarget.focus();
  }

  /** Closes a modal dialog by ID and restores previous focus. */
  function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    if (modalId === "confirmModal") {
      uiState.confirmCallback = null;
    }
    if (uiState.lastFocusedEl && typeof uiState.lastFocusedEl.focus === "function") {
      uiState.lastFocusedEl.focus();
      uiState.lastFocusedEl = null;
    }
  }

  /** Opens the Add/Edit Doctor modal. */
  function openDoctorModal(doctor) {
    document.getElementById("doctorForm").reset();
    showFormErrors("doctorFormErrors", []);

    if (doctor) {
      document.getElementById("doctorModalTitle").textContent = "Edit Doctor";
      document.getElementById("doctorSaveBtn").textContent = "Save Changes";
      document.getElementById("doctorIdField").value = doctor.id;
      document.getElementById("doctorName").value = doctor.name;
      document.getElementById("doctorDepartment").value = doctor.department;
      document.getElementById("doctorFee").value = doctor.fee;
      document.getElementById("doctorPhone").value = doctor.phone || "";
    } else {
      document.getElementById("doctorModalTitle").textContent = "Add Doctor";
      document.getElementById("doctorSaveBtn").textContent = "Add Doctor";
      document.getElementById("doctorIdField").value = "";
    }

    openModal("doctorModal");
  }

  /** Opens the Register/Edit Patient modal. */
  function openPatientModal(patient) {
    document.getElementById("patientForm").reset();
    showFormErrors("patientFormErrors", []);
    document.getElementById("patientDob").max = getTodayISO();

    if (patient) {
      document.getElementById("patientModalTitle").textContent = "Edit Patient";
      document.getElementById("patientSaveBtn").textContent = "Save Changes";
      document.getElementById("patientInternalId").value = patient.id;
      document.getElementById("patientCode").value = patient.patientId;
      document.getElementById("patientName").value = patient.name;
      document.getElementById("patientGender").value = patient.gender;
      document.getElementById("patientDob").value = patient.dob;
      document.getElementById("patientBloodGroup").value =
        patient.bloodGroup || "";
      document.getElementById("patientPhone").value = patient.phone || "";
      document.getElementById("patientAddress").value = patient.address || "";
    } else {
      document.getElementById("patientModalTitle").textContent =
        "Register Patient";
      document.getElementById("patientSaveBtn").textContent = "Register Patient";
      document.getElementById("patientInternalId").value = "";
    }

    openModal("patientModal");
  }

  /** Opens a custom confirmation dialog instead of window.confirm(). */
  function openConfirmDialog({ title, message, confirmLabel, onConfirm }) {
    document.getElementById("confirmTitle").textContent = title;
    document.getElementById("confirmMessage").textContent = message;
    document.getElementById("confirmOkBtn").textContent =
      confirmLabel || "Confirm";
    uiState.confirmCallback = onConfirm;
    openModal("confirmModal");
  }

  /** Shows a green success or red error toast message. */
  function showToast(message, type) {
    const container = document.getElementById("toastContainer");
    const toast = document.createElement("div");
    const isError = type === "error";
    toast.className = `toast ${isError ? "error" : "success"}`;
    toast.setAttribute("role", isError ? "alert" : "status");

    const icon = isError
      ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01" stroke-linecap="round"/></svg>`
      : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.3 2.3 4.7-5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

    toast.innerHTML = `
      ${icon}
      <span class="toast-msg">${escapeHtml(message)}</span>
      <button type="button" class="toast-close" aria-label="Dismiss notification">&times;</button>
    `;

    const removeToast = () => {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    };

    toast.querySelector(".toast-close").addEventListener("click", removeToast);
    container.appendChild(toast);
    window.setTimeout(removeToast, isError ? 5200 : 3800);
  }

  /** Opens mobile drawer sidebar. */
  function openMobileSidebar() {
    document.getElementById("sidebar").classList.add("open");
    document.getElementById("sidebarOverlay").classList.add("visible");
    document
      .getElementById("menuToggleBtn")
      .setAttribute("aria-expanded", "true");
  }

  /** Closes mobile drawer sidebar. */
  function closeMobileSidebar() {
    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("sidebarOverlay").classList.remove("visible");
    document
      .getElementById("menuToggleBtn")
      .setAttribute("aria-expanded", "false");
  }

  /* ========================================================================
     7. EVENT LISTENERS
     ======================================================================== */

  function bindEvents() {
    /* Sidebar navigation */
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => setActiveView(btn.dataset.view));
    });

    /* Inline "Manage Appointments" link on dashboard */
    document.querySelectorAll("[data-goto]").forEach((btn) => {
      btn.addEventListener("click", () => setActiveView(btn.dataset.goto));
    });

    /* Mobile sidebar drawer */
    document
      .getElementById("menuToggleBtn")
      .addEventListener("click", openMobileSidebar);
    document
      .getElementById("sidebarCloseBtn")
      .addEventListener("click", closeMobileSidebar);
    document
      .getElementById("sidebarOverlay")
      .addEventListener("click", closeMobileSidebar);

    /* Reset sample data button */
    document.getElementById("resetDataBtn").addEventListener("click", () => {
      closeMobileSidebar();
      openConfirmDialog({
        title: "Reset Sample Data",
        message:
          "This will replace all current doctors, patients, and appointments with the default sample records. Continue?",
        confirmLabel: "Reset Data",
        onConfirm: resetSampleData,
      });
    });

    /* Doctor search & add */
    document
      .getElementById("doctorSearchInput")
      .addEventListener("input", (e) => {
        uiState.doctorSearch = e.target.value;
        renderDoctorsTable();
      });

    document
      .getElementById("addDoctorBtn")
      .addEventListener("click", () => openDoctorModal(null));

    /* Patient search & register */
    document
      .getElementById("patientSearchInput")
      .addEventListener("input", (e) => {
        uiState.patientSearch = e.target.value;
        renderPatientsTable();
      });

    document
      .getElementById("addPatientBtn")
      .addEventListener("click", () => openPatientModal(null));

    /* Doctor form submit */
    document.getElementById("doctorForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const id = document.getElementById("doctorIdField").value;
      const name = document.getElementById("doctorName").value.trim();
      const department = document.getElementById("doctorDepartment").value;
      const feeRaw = document.getElementById("doctorFee").value.trim();
      const phone = document.getElementById("doctorPhone").value.trim();

      const errors = validateDoctorInput({ name, department, feeRaw, phone });
      if (errors.length > 0) {
        showFormErrors("doctorFormErrors", errors);
        showToast(errors[0], "error");
        return;
      }

      const fee = Number(feeRaw);
      if (id) {
        const existing = getDoctorById(id);
        if (existing) {
          existing.name = name;
          existing.department = department;
          existing.fee = fee;
          existing.phone = phone;
          saveToStorage(db);
          showToast(`${name} updated successfully.`, "success");
        }
      } else {
        db.doctors.push({
          id: generateId("doc"),
          name,
          department,
          fee,
          phone,
        });
        saveToStorage(db);
        showToast(`${name} added successfully.`, "success");
      }

      closeModal("doctorModal");
      renderAll();
    });

    /* Patient form submit */
    document.getElementById("patientForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const internalId = document.getElementById("patientInternalId").value;
      const patientId = document.getElementById("patientCode").value.trim();
      const name = document.getElementById("patientName").value.trim();
      const gender = document.getElementById("patientGender").value;
      const dob = document.getElementById("patientDob").value;
      const bloodGroup = document.getElementById("patientBloodGroup").value;
      const phone = document.getElementById("patientPhone").value.trim();
      const address = document.getElementById("patientAddress").value.trim();

      const errors = validatePatientInput({
        internalId,
        patientId,
        name,
        gender,
        dob,
        bloodGroup,
        phone,
      });

      if (errors.length > 0) {
        showFormErrors("patientFormErrors", errors);
        showToast(errors[0], "error");
        return;
      }

      if (internalId) {
        const existing = getPatientById(internalId);
        if (existing) {
          existing.patientId = patientId;
          existing.name = name;
          existing.gender = gender;
          existing.dob = dob;
          existing.bloodGroup = bloodGroup;
          existing.phone = phone;
          existing.address = address;
          saveToStorage(db);
          showToast(`${name} updated successfully.`, "success");
        }
      } else {
        db.patients.push({
          id: generateId("pat"),
          patientId,
          name,
          gender,
          dob,
          bloodGroup,
          phone,
          address,
        });
        saveToStorage(db);
        showToast(`${name} registered successfully.`, "success");
      }

      closeModal("patientModal");
      renderAll();
    });

    /* Appointment booking form controls */
    document.getElementById("apptDoctor").addEventListener("change", () => {
      syncFromStorage();
      refreshBookingFeeNote();
      refreshTimeSlots();
      document.getElementById("apptFormError").hidden = true;
    });

    document.getElementById("apptDate").addEventListener("change", () => {
      syncFromStorage();
      refreshTimeSlots();
      document.getElementById("apptFormError").hidden = true;
    });

    document
      .getElementById("appointmentForm")
      .addEventListener("submit", (e) => {
        e.preventDefault();
        const errorEl = document.getElementById("apptFormError");
        errorEl.hidden = true;

        const payload = {
          patientId: document.getElementById("apptPatient").value,
          doctorId: document.getElementById("apptDoctor").value,
          date: document.getElementById("apptDate").value,
          time: document.getElementById("apptTime").value,
        };

        const result = bookAppointment(payload);
        if (!result.ok) {
          errorEl.textContent = result.error;
          errorEl.hidden = false;
          showToast(result.error, "error");
          if (result.conflict) {
            refreshTimeSlots();
          }
          return;
        }

        const doctor = getDoctorById(payload.doctorId);
        showToast(
          `Appointment booked with ${doctor ? doctor.name : "doctor"} for ${formatShortDate(payload.date)} at ${payload.time}.`,
          "success"
        );
        document.getElementById("apptTime").value = "";
        renderAll();
      });

    /* Appointment filters */
    document.getElementById("filterDate").addEventListener("change", (e) => {
      uiState.filterDate = e.target.value;
      renderAppointmentsTable();
    });

    document.getElementById("filterStatus").addEventListener("change", (e) => {
      uiState.filterStatus = e.target.value;
      renderAppointmentsTable();
    });

    document.getElementById("clearFiltersBtn").addEventListener("click", () => {
      uiState.filterDate = "";
      uiState.filterStatus = "All";
      document.getElementById("filterDate").value = "";
      document.getElementById("filterStatus").value = "All";
      renderAppointmentsTable();
    });

    /* Delegated row action buttons (Doctors, Patients, Appointments) */
    document
      .getElementById("mainContent")
      .addEventListener("click", handleTableAction);

    /* Confirm dialog confirm button */
    document.getElementById("confirmOkBtn").addEventListener("click", () => {
      const fn = uiState.confirmCallback;
      closeModal("confirmModal");
      if (typeof fn === "function") fn();
    });

    /* Modal close buttons & backdrop click */
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
    });

    document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) closeModal(backdrop.id);
      });
    });

    /* Escape key closes open modal or mobile drawer */
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      const openBackdrop = document.querySelector(
        ".modal-backdrop:not([hidden])"
      );
      if (openBackdrop) {
        closeModal(openBackdrop.id);
        return;
      }
      if (document.getElementById("sidebar").classList.contains("open")) {
        closeMobileSidebar();
      }
    });
  }

  /** Handles Edit, Delete, Complete, and Cancel button clicks inside tables. */
  function handleTableAction(event) {
    const btn = event.target.closest("button[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;

    switch (action) {
      case "edit-doctor": {
        const doc = getDoctorById(id);
        if (doc) openDoctorModal(doc);
        break;
      }

      case "delete-doctor": {
        const doc = getDoctorById(id);
        if (!doc) return;
        const scheduledCount = countDoctorScheduledAppointments(id);
        if (scheduledCount > 0) {
          showToast(
            `Cannot delete ${doc.name}: ${scheduledCount} scheduled appointment${scheduledCount > 1 ? "s exist" : " exists"}. Please complete or cancel them first.`,
            "error"
          );
          return;
        }
        openConfirmDialog({
          title: "Delete Doctor",
          message: `Are you sure you want to delete ${doc.name} (${doc.department})?`,
          confirmLabel: "Delete Doctor",
          onConfirm: () => {
            const res = deleteDoctor(id);
            if (!res.ok) {
              showToast(res.error, "error");
              return;
            }
            renderAll();
            showToast(`${doc.name} has been deleted.`, "success");
          },
        });
        break;
      }

      case "edit-patient": {
        const pat = getPatientById(id);
        if (pat) openPatientModal(pat);
        break;
      }

      case "delete-patient": {
        const pat = getPatientById(id);
        if (!pat) return;
        const apptCount = countPatientAppointments(id);
        const apptText =
          apptCount === 0
            ? "This patient has no appointments."
            : `${apptCount} appointment${apptCount > 1 ? "s" : ""} linked to this patient will also be deleted.`;
        openConfirmDialog({
          title: "Delete Patient",
          message: `Are you sure you want to delete ${pat.name} (${pat.patientId})? ${apptText}`,
          confirmLabel: "Delete Patient",
          onConfirm: () => {
            const removed = deletePatientCascade(id);
            renderAll();
            const suffix =
              removed > 0
                ? ` and ${removed} appointment${removed > 1 ? "s" : ""}`
                : "";
            showToast(`Deleted ${pat.name}${suffix}.`, "success");
          },
        });
        break;
      }

      case "complete-appointment": {
        const res = completeAppointment(id);
        if (!res.ok) {
          showToast(res.error, "error");
          return;
        }
        renderAll();
        showToast("Appointment marked as completed.", "success");
        break;
      }

      case "cancel-appointment": {
        const res = cancelAppointment(id);
        if (!res.ok) {
          showToast(res.error, "error");
          return;
        }
        renderAll();
        showToast("Appointment cancelled. The time slot is now free.", "success");
        break;
      }

      case "delete-appointment": {
        const apt = db.appointments.find((a) => a.id === id);
        if (!apt) return;
        const pat = getPatientById(apt.patientId);
        const doc = getDoctorById(apt.doctorId);
        openConfirmDialog({
          title: "Delete Appointment",
          message: `Delete the appointment for ${pat ? pat.name : "this patient"} with ${doc ? doc.name : "this doctor"} on ${formatShortDate(apt.date)} at ${apt.time}?`,
          confirmLabel: "Delete Appointment",
          onConfirm: () => {
            deleteAppointment(id);
            renderAll();
            showToast("Appointment deleted.", "success");
          },
        });
        break;
      }
    }
  }

  /* ========================================================================
     8. INITIALIZATION
     ======================================================================== */

  function init() {
    populateStaticSelects();
    loadData();
    bindEvents();
    document.getElementById("apptDate").value = getTodayISO();
    renderAll();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
