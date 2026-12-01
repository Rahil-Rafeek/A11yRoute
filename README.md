# A11yRoute — Adaptive Intelligence for Assistive Technology

**Hackathon:** SpectoV National Hackathon (SNH'26)  
**Problem Statement:** SNH-AI-02 — NeuroRoute: Self-Optimizing AI Inference Architecture  
**Status:** Day 2 Real Vision, OCR, Image Pipeline & SQLite Persistence Complete

---

## Overview

A11yRoute is an adaptive AI inference orchestration system designed for assistive-technology workloads. Instead of sending every request through a single expensive fixed pipeline (e.g., running Object Detection + OCR + Vision-Language reasoning on every frame), A11yRoute profiles each incoming task's complexity, safety risk, and computational budget, then dynamically selects the minimal capable execution pathway.

### Day 2 Scope & Real Inference Honesty

On **Day 2**, A11yRoute adds real local vision & OCR adapters, multipart image upload, and SQLite persistence (`a11yroute.db`), optimized for 8 GB Apple Silicon via lazy singleton loading:

- **Executable Components (4):**
  - `fast_heuristic_triage` (in-process deterministic intent/metadata triage)
  - `yolov8n_detector` (real Ultralytics YOLOv8n 80-class COCO detector, lazy-loaded)
  - `paddleocr_reader` (real PP-OCR ONNX text extraction via `rapidocr-onnxruntime` + `onnxruntime` — chosen for Python 3.14 arm64 macOS compatibility where `paddlepaddle` lacks cp314 wheels)
  - `safety_policy_verifier` (deterministic plan & safety gate verifier)
- **Configured (Pending Day 3):** `vlm_contextual_reasoner` remains `configured` (`planned_not_integrated`). Visual tasks without an uploaded image report `missing_input` honestly rather than fabricating detections or text.

---

## Project Structure

```text
a11yroute/
├── .env.example
├── .gitignore
├── README.md
├── backend/
│   ├── pytest.ini
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py                  # FastAPI entry point, CORS, lifespan, error handlers
│   │   ├── api/routes.py            # /health, /api/v1/tasks/route, /models, /history, /metrics
│   │   ├── core/config.py           # Pydantic-settings environment configuration
│   │   ├── core/logging.py          # Structured logging setup
│   │   ├── schemas/task.py          # Request, profile, risk, plan, and telemetry schemas
│   │   ├── profiler/complexity.py   # Transparent rule-based task complexity profiler
│   │   ├── risk/assessment.py       # Assistive safety & uncertainty risk assessor
│   │   ├── budget/manager.py        # Latency/cost budget tier & override resolution
│   │   ├── registry/models.py       # Model & component registry (executable vs configured)
│   │   ├── routing/planner.py       # Adaptive pathway selector & DAG builder
│   │   ├── execution/engine.py      # Day 1 stage execution & integration-status tracker
│   │   ├── verification/confidence.py # Deterministic capability & safety gate verifier
│   │   ├── benchmarking/tracker.py  # Live history & aggregate telemetry tracker
│   │   └── orchestrator/engine.py   # End-to-end orchestration coordinator
│   └── tests/                       # Pytest unit & FastAPI integration suite
└── frontend/
    ├── package.json
    ├── vite.config.ts
    ├── tailwind.config.js
    └── src/
        ├── App.tsx                  # Main infrastructure dashboard
        ├── api/client.ts            # Typed FastAPI client
        ├── types/a11yroute.ts       # TypeScript API contracts
        └── components/              # TaskSubmit, ComplexityRisk, ExecutionGraph, Registry, HistoryMetrics
```

---

## Setup & Running Locally

### Prerequisites
- Python 3.10+ (verified on Python 3.14.5)
- Node.js 20+ and npm (verified on Node v20.20.2 / npm 10.8.2)

### 1. Environment Configuration
Optionally copy `.env.example` to `.env` if you want custom settings:
```bash
cp .env.example .env
```

### 2. Run the Backend (FastAPI)
```bash
cd backend
# Optional: create/activate a virtualenv and install requirements.txt
# python3 -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt
python3 -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```
Backend endpoints:
- Health check: `http://127.0.0.1:8000/health`
- Interactive OpenAPI docs: `http://127.0.0.1:8000/docs`

### 3. Run the Frontend (React + Vite + Tailwind)
In a separate terminal:
```bash
cd frontend
npm install
npm run dev
```
Open `http://127.0.0.1:5173` in your browser.

---

## Running Tests

### Backend Unit & Integration Tests
```bash
cd backend
python3 -m pytest -v
```

### Frontend Type-Check & Build
```bash
cd frontend
npm run build
```

---

## Roadmap

- **Day 1 (Done):** Core architecture, rule-based profiler & risk assessor, model registry, adaptive router, FastAPI backend, React dashboard, unit & integration tests.
- **Day 2:** Real YOLOv8n and PaddleOCR local inference adapters, image upload & visual preprocessing, real measured per-model latency benchmarking.
- **Day 3:** VLM escalation integration, confidence-based fallback/escalation cascades, multi-stage verification.
- **Days 4–5:** End-to-end benchmarking vs fixed baseline pipeline, accessibility polish (screen-reader & keyboard flow), demo scenarios & final submission packaging.

