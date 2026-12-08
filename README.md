# Individual Faculty Development Summary

A full-stack GenAI web application that consolidates each faculty member's Faculty Development Programs (FDPs) into an appraisal-ready individual profile organized by **category**, **duration**, and **year**.

## Technology Stack

- **Frontend:** React.js (Vite) + Tailwind CSS + Recharts
- **Backend:** Python + FastAPI
- **Database:** SQLite3
- **GenAI:** Groq API (`openai/gpt-oss-120b`)
- **Deployment:** Vercel (frontend) & Render (backend)

## Repository Structure

```text
FDS/
├── frontend/                 # React + Vite frontend application (Vercel)
│   ├── public/               # Static public files served as-is
│   ├── src/
│   │   ├── assets/           # Static media, icons, and branding assets
│   │   ├── components/       # Modular UI components grouped by domain
│   │   │   ├── ai/           # GenAI appraisal narrative & insights UI
│   │   │   ├── charts/       # Recharts visualizations (category, duration, year)
│   │   │   ├── faculty/      # Faculty selector, profile header, and metadata cards
│   │   │   ├── fdp/          # FDP record tables, filters, and entry/import forms
│   │   │   └── layout/       # App shell, navigation, and shared layout components
│   │   ├── hooks/            # Custom React hooks for data fetching & state
│   │   ├── pages/            # Route-level page views
│   │   ├── services/         # API client modules for backend communication
│   │   └── utils/            # Frontend formatting and validation helpers
│   ├── .env.example          # Frontend environment variable template
│   ├── index.html            # Vite HTML entry point
│   ├── package.json          # Frontend dependencies and scripts
│   └── vite.config.js        # Vite + Tailwind CSS configuration
├── backend/                  # Python + FastAPI backend service (Render)
│   ├── app/
│   │   ├── core/             # App configuration, settings, and constants
│   │   ├── db/               # SQLite3 connection and schema initialization
│   │   ├── models/           # Domain models and database table helpers
│   │   ├── routers/          # Modular FastAPI route handlers
│   │   ├── schemas/          # Pydantic request/response schemas
│   │   ├── services/         # Business logic, aggregation, and Groq API integration
│   │   ├── utils/            # Shared backend utilities
│   │   └── main.py           # FastAPI application entrypoint
│   ├── data/                 # Local SQLite3 database storage (ignored in Git)
│   ├── tests/                # Backend unit and API tests
│   ├── .env.example          # Backend environment variable template
│   └── requirements.txt      # Python dependencies
├── .gitignore                # Git ignore rules for frontend, backend, and secrets
└── README.md                 # Project overview and setup documentation
```

## Setup & Local Multi-Instance Load Balancing

1. **Backend:** Create a Python virtual environment in `backend/`, install `requirements.txt`, copy `backend/.env.example` to `backend/.env` with your `GROQ_API_KEY`, and run `uvicorn app.main:app --reload`.
2. **Frontend:** Run `npm install` inside `frontend/`, copy `frontend/.env.example` to `frontend/.env`, and run `npm run dev`.
3. **Docker Compose (Nginx Round Robin + 3 FastAPI Instances):**
   Run `docker compose up --build` from the project root (`FDS/`). Nginx listens on `http://localhost:8000` (`nginx/nginx.conf`), distributes requests in **Round Robin** across `backend-1`, `backend-2`, and `backend-3`, shares `./backend/data` across all replicas, and exposes `/nginx-health`, `/health`, and `/health/ready`.

## Deployment Targets

- **Frontend (Vercel):** Root directory set to `frontend`, build command `npm run build`, output directory `dist`.
- **Backend (Render):** Root directory set to `backend`, start command `uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips="*"` (health check path: `/health/ready`).
