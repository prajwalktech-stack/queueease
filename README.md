# QueueEase

**QueueEase** is a real-time token queue management system built for clinics and college offices. Visitors scan a QR code on their phone to receive a token, track their live queue position and estimated wait time, and recover their token automatically after refreshing or losing internet. Staff manage queues from a protected dashboard, waiting rooms show a live **Now Serving** display screen, and reports summarize daily volume, average wait time, and peak hours.

## Features

- **QR Code Check-In:** Each service desk generates a scannable QR code that opens the visitor form with that desk pre-selected.
- **Live Visitor Ticket:** Shows the current serving token, position in line, and estimated wait time in real time via Socket.IO.
- **Refresh & Offline Recovery:** Active tokens are persisted in `localStorage` and synced by `publicId` (`UUID`) on reconnect or page reload.
- **Concurrency-Safe Daily Tokens:** Token numbers reset every day and are allocated inside a PostgreSQL transaction using `daily_counters` row locking (`INSERT ... ON CONFLICT DO UPDATE`), backed by a `UNIQUE` constraint.
- **Protected Staff Desk:** JWT-authenticated dashboard with **bcrypt**-hashed passwords to Call Next (`FOR UPDATE SKIP LOCKED`), Skip, Recall, and Close tokens.
- **Public Display Screen:** Large, readable **Now Serving** board for TVs and tablets with next-in-line tokens and desk QR codes.
- **Reports & Analytics:** Filterable daily token counts, average wait times, and peak hours.

## Tech Stack

- **Frontend:** React (Vite), React Router, Socket.IO Client, `qrcode`, plain CSS (`Inter` font)
- **Backend:** Node.js, Express, Socket.IO, `bcryptjs`, `jsonwebtoken`, `helmet`, `express-rate-limit`
- **Database:** PostgreSQL (`pg`)

## Folder Structure

```text
queueease/
├── README.md
├── database/
│   ├── schema.sql
│   └── seed.sql
├── backend/
│   ├── .env.example
│   ├── package.json
│   ├── scripts/initDb.js
│   ├── src/
│   │   ├── app.js
│   │   ├── server.js
│   │   ├── config/{db.js,env.js}
│   │   ├── middleware/{auth.js,errorHandler.js}
│   │   ├── routes/{authRoutes.js,serviceRoutes.js,tokenRoutes.js,staffRoutes.js,reportRoutes.js}
│   │   ├── services/{tokenService.js,reportService.js}
│   │   ├── socket/socket.js
│   │   └── utils/validators.js
│   └── tests/tokenService.test.js
└── frontend/
    ├── .env.example
    ├── index.html
    ├── package.json
    ├── vercel.json
    ├── vite.config.js
    └── src/
        ├── main.jsx
        ├── App.jsx
        ├── styles.css
        ├── api.js
        ├── socket.js
        ├── components/{Header.jsx,StatusBadge.jsx}
        └── pages/{VisitorPage.jsx,DisplayPage.jsx,StaffLoginPage.jsx,StaffDashboardPage.jsx,ReportsPage.jsx}
```

## Quick Local Setup

### Prerequisites
- Node.js 18.17+ (LTS recommended)
- PostgreSQL 12+

### 1. Create the Database
```sql
CREATE DATABASE queueease;
```

### 2. Configure & Start Backend
```bash
cd backend
cp .env.example .env
# Edit backend/.env with your PostgreSQL password and a random JWT_SECRET
npm install
npm run db:init
npm run dev
```
Backend runs at `http://localhost:5000`.

### 3. Configure & Start Frontend
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
Frontend runs at `http://localhost:5173`.

### Default Seeded Staff Accounts
- **Admin:** `admin@queueease.local` / `Admin@123`
- **Staff:** `staff@queueease.local` / `Staff@123`

Change these in `.env` before deploying to production.

## Running Tests

Unit tests (no database required):
```bash
cd backend
npm test
```

Real PostgreSQL concurrency test (25 simultaneous token requests):
```bash
cd backend
# macOS / Linux:
TEST_DATABASE_URL="postgresql://postgres:postgres@localhost:5432/queueease" npm test
# Windows PowerShell:
$env:TEST_DATABASE_URL="postgresql://postgres:postgres@localhost:5432/queueease"; npm test
```

## Key API Endpoints

| Method | Endpoint | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/health` | Public | Health check |
| GET | `/api/services` | Public | List active desks and waiting counts |
| POST | `/api/tokens` | Public | Issue a unique token in a DB transaction |
| GET | `/api/tokens/:publicId` | Public | Restore a visitor's token and wait estimate |
| POST | `/api/tokens/:publicId/cancel` | Public | Cancel a waiting token |
| GET | `/api/display` | Public | Public "Now Serving" snapshot |
| POST | `/api/auth/login` | Public | Authenticate staff and return JWT |
| GET | `/api/staff/queue/:serviceId` | Bearer JWT | Load desk queue state |
| POST | `/api/staff/queue/:serviceId/call-next` | Bearer JWT | Call next waiting token safely |
| POST | `/api/staff/tokens/:id/skip` | Bearer JWT | Skip a waiting or serving token |
| POST | `/api/staff/tokens/:id/recall` | Bearer JWT | Recall a skipped or serving token |
| POST | `/api/staff/tokens/:id/complete` | Bearer JWT | Close a serving or skipped token |
| GET | `/api/reports/summary?days=7` | Bearer JWT | Daily volume, average wait, peak hours |

## Free Deployment Summary

1. **PostgreSQL:** Create a free database on [Neon](https://neon.tech) and copy its connection string.
2. **Backend:** Deploy `backend/` on [Render](https://render.com) (Web Service, `DATABASE_SSL=true`, set `DATABASE_URL`, `JWT_SECRET`, `FRONTEND_URL`). Run `npm run db:init` once via Render Shell or locally pointing to the Neon URL.
3. **Frontend:** Deploy `frontend/` on [Vercel](https://vercel.com) with `VITE_API_URL` set to your Render backend URL.

## License

MIT — Free to learn from, adapt, and showcase in your portfolio.
