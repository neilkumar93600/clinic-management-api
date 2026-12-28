-- All times are stored in UTC.

CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(254) NOT NULL,
  password_hash CHAR(60)     NOT NULL,
  role          ENUM('PATIENT', 'DOCTOR') NOT NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email)
);

CREATE TABLE IF NOT EXISTS doctors (
  user_id        INT UNSIGNED PRIMARY KEY,
  specialization VARCHAR(100) NOT NULL,
  KEY idx_doctors_specialization (specialization),
  CONSTRAINT fk_doctors_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS patients (
  user_id       INT UNSIGNED PRIMARY KEY,
  date_of_birth DATE NULL,
  blood_group   ENUM('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-') NULL,
  allergies     VARCHAR(1000) NULL,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_patients_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS appointments (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  patient_id       INT UNSIGNED NOT NULL,
  doctor_id        INT UNSIGNED NOT NULL,
  appointment_date DATETIME     NOT NULL,
  reason           VARCHAR(500) NOT NULL,
  status           ENUM('REQUESTED', 'ACCEPTED', 'REJECTED', 'COMPLETED') NOT NULL DEFAULT 'REQUESTED',
  created_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  -- Serves both "my appointments" and the "may this doctor see this patient" check
  KEY idx_appointments_doctor (doctor_id, patient_id, status),
  KEY idx_appointments_patient (patient_id, appointment_date),
  CONSTRAINT fk_appointments_patient FOREIGN KEY (patient_id) REFERENCES patients (user_id),
  CONSTRAINT fk_appointments_doctor FOREIGN KEY (doctor_id) REFERENCES doctors (user_id)
);

CREATE TABLE IF NOT EXISTS medical_reports (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  patient_id    INT UNSIGNED NOT NULL,
  title         VARCHAR(150) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  stored_name   VARCHAR(50)  NOT NULL,
  mime_type     VARCHAR(50)  NOT NULL,
  size_bytes    INT UNSIGNED NOT NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_reports_stored_name (stored_name),
  KEY idx_reports_patient (patient_id, created_at),
  CONSTRAINT fk_reports_patient FOREIGN KEY (patient_id) REFERENCES patients (user_id)
);

CREATE TABLE IF NOT EXISTS doctor_notes (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  appointment_id INT UNSIGNED  NOT NULL,
  note           VARCHAR(5000) NOT NULL,
  created_at     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_notes_appointment (appointment_id),
  CONSTRAINT fk_notes_appointment FOREIGN KEY (appointment_id) REFERENCES appointments (id)
);
