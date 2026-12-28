# Clinic Management API

Backend API for a clinic. Patients manage a health profile, request appointments and upload medical reports. Doctors manage appointment requests, write notes, and can see a patient's data only after accepting an appointment with them.

**Stack:** Node.js 20+, Express 5, MySQL 8, Multer

## Run with Docker

The only requirement is Docker.

```bash
docker compose up --build
docker compose exec api npm run seed    # optional: demo users, in a second terminal
```

| What | Where |
|---|---|
| API | http://localhost:4000/api/v1 |
| Swagger UI | http://localhost:4000/docs |
| Emails sent by the API (test inbox) | http://localhost:8025 |

The database tables are created automatically. Demo users: `doctor@clinic.example` and `patient@clinic.example`, password `Password123!`.

## Run without Docker

You need Node.js 20.12 or newer and MySQL 8.

1. Create the database and a user:

   ```sql
   CREATE DATABASE clinic CHARACTER SET utf8mb4;
   CREATE USER 'clinic'@'localhost' IDENTIFIED BY 'clinic';
   GRANT ALL PRIVILEGES ON clinic.* TO 'clinic'@'localhost';
   ```

2. Install the packages and create your settings file:

   ```bash
   npm ci
   cp .env.example .env
   ```

3. Edit `.env`:
   - Set `JWT_SECRET`. The file shows a command that generates one.
   - Change the port in `DATABASE_URL` to `3306`. The default, `3307`, is the MySQL from Docker.
   - Set `SMTP_URL` to your mail server. Without one the API still works, and each failed email is written to the log.

4. Create the tables, add demo users if you want them, and start the server:

   ```bash
   npm run migrate
   npm run seed
   npm start
   ```

To create the tables by hand instead of running `npm run migrate`, import [database/schema.sql](database/schema.sql):

```bash
mysql -u clinic -p clinic < database/schema.sql
```

## API

Every endpoint except register and login needs an `Authorization: Bearer <token>` header. Full details are in [docs/swagger.yaml](docs/swagger.yaml), and there is a [Postman collection](docs/postman_collection.json).

To use the collection, open the "Upload a report" request, choose a PDF, JPG or PNG file, then run the folders from top to bottom. Tokens and ids are filled in automatically. Register and login allow 20 calls per 15 minutes, which is enough for 5 full runs.

| Method and path | Who | What |
|---|---|---|
| `POST /auth/register` | Anyone | Register as `PATIENT` or `DOCTOR` |
| `POST /auth/login` | Anyone | Get a token |
| `GET /doctors?specialization=` | Any user | Search doctors |
| `GET /patients/me`, `PATCH /patients/me` | Patient | View or update own profile |
| `GET /patients/:id` | Doctor with access | View a patient's profile |
| `POST /appointments` | Patient | Request an appointment |
| `GET /appointments` | Any user | List own appointments |
| `PATCH /appointments/:id/status` | Assigned doctor | Accept, reject or complete |
| `POST /appointments/:id/notes` | Assigned doctor | Add a note |
| `GET /appointments/:id/notes` | Patient, doctor with access | Read notes |
| `POST /reports` | Patient | Upload one report with a title |
| `GET /reports` | Patient | List own reports |
| `GET /patients/:id/reports` | Doctor with access | List a patient's reports |
| `GET /reports/:id/download` | Patient, doctor with access | Download a report |
| `DELETE /reports/:id` | Patient | Delete own report and its file |

**Doctor with access** means a doctor who has an `ACCEPTED` or `COMPLETED` appointment with that patient.

### Appointment statuses

```
REQUESTED ──> ACCEPTED ──> COMPLETED   (needs at least one doctor note)
    └───────> REJECTED
```

Any other change returns `409 Conflict`.

## Design decisions

- **One access rule.** Profile, reports and notes all use the same check, `canAccessPatient` in [patients.service.js](src/modules/patients/patients.service.js).
- **Status changes are a single SQL `UPDATE`** that contains all the rules, so two requests at the same moment cannot both succeed.
- **Emails are sent after the database change and in the background.** A failed email is logged and never changes the result. There is no retry.
- **Uploads are checked three ways:** extension, MIME type and the first bytes of the file. Files get a random name in a folder that is not public, and can only be downloaded through the API.
- **`404` instead of `403`** for appointments, notes and reports that belong to someone else, so nobody can find out which ids exist.

Where the requirements left room, I chose:

- Doctors with access can also read the patient's reports, not only the profile and notes.
- Those doctors can read each other's notes about the patient. Only the doctor of the appointment can add one.
- Notes cannot be edited or deleted by anyone.
- Double booking is not blocked. The doctor decides by accepting or rejecting.
- An appointment date is either a date and time with a time zone, or `YYYY-MM-DD`, which means 00:00 UTC. It is stored and returned in UTC.

## Project structure

```
src/
  server.js, app.js, routes.js   start-up, Express setup, route list
  config/                        environment variables, MySQL pool
  middleware/                    login check, roles, rate limits, validation, upload, errors
  modules/<feature>/             routes -> schema -> controller -> service
database/                        migrations, schema export, demo data
docs/                            Swagger file, Postman collection
storage/reports/                 uploaded files (never committed)
tests/                           API tests against a real MySQL
```

In each module, `routes` lists the endpoints, `schema` validates input, `controller` handles HTTP, and `service` holds the rules and SQL.

## Tests

The tests start the real app and use a separate database, `clinic_test`, which they create themselves.

```bash
docker compose up -d --wait mysql
npm ci
npm test
```

To use another MySQL server, set `TEST_DATABASE_URL`. Its user must be allowed to create databases.
