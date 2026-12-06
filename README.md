# A11yRoute — Adaptive Intelligence for Assistive Technology

> **The Right AI. The Right Path. The Right Time.**

**Event:** SpectoV National Hackathon (SNH'26)
**Problem Statement:** `SNH-AI-02` — *NeuroRoute: Self-Optimizing AI Inference Architecture*
**Status:** Complete 5-day prototype (real YOLOv8n + PP-OCR ONNX + closed-loop VLM escalation + Benchmark Lab, backend pytest suite)

**Submission links**

- Demo video: `<ADD LINK>`
- Live demo (optional): `<ADD LINK>`
- Source: https://github.com/Rahil-Rafeek/A11yRoute

---

## 1. Problem & Assistive Motivation

Assistive-technology wearables (such as smart glasses for blind, low-vision, and deaf/hard-of-hearing users) operate under strict **latency, battery, and safety** constraints. Traditional AI pipelines route every camera frame through a rigid, monolithic cascade (`Object Detection -> OCR -> Vision-Language Model`), causing three critical failures:

1. **Wasted Compute & Battery Drain:** Checking whether a chair or bus is ahead does not require OCR or a multi-second VLM.
2. **Unacceptable Real-Time Latency:** Running heavy multimodal reasoning on every frame blocks timely hazard alerts during navigation or street crossings.
3. **Silent Low-Confidence Hazards:** Conversely, trusting a fast lightweight detector blindly when a frame is dark, blurry, or safety-critical can miss obstacles or misread medication dosages.

**A11yRoute** solves `SNH-AI-02` via **closed-loop adaptive AI inference orchestration**: every task is profiled for complexity, safety risk, and compute budget, routed along the minimal capable DAG, monitored at runtime for confidence/ambiguity, and dynamically escalated, or safely abstained, when perception confidence is insufficient.

---

## 2. System Architecture

```mermaid
flowchart TD
    U["User / Assistive Wearable Input (Task + Image + Budget Tier)"] --> P["Task Profiler (complexity.py)"]
    P --> R["Risk & Uncertainty Assessor (assessment.py)"]
    R --> B["Budget Manager (LOW / BALANCED / HIGH)"]
    B --> PL["Adaptive Graph Planner (planner.py)"]
    PL --> EX["Multi-Stage Execution Engine (engine.py)"]

    subgraph Perception["Stage 1-2: Lightweight Local Perception"]
        T["fast_heuristic_triage (~5 ms, 0.1 u)"] --> Y["yolov8n_detector (Ultralytics YOLOv8n)"]
        T --> O["paddleocr_reader (RapidOCR PP-OCR ONNX)"]
    end

    EX --> Perception
    Perception --> GATE{"Runtime Confidence & Risk Gate"}

    GATE -->|"High Confidence & Risk < 0.70"| V["safety_policy_verifier (Fast-Path Output)"]
    GATE -->|"Low Vision < 0.55 / Low OCR < 0.78 / Risk >= 0.70"| BUD{"Budget Permits or Non-LOW Safety Override?"}

    BUD -->|"Yes"| VLM["Runtime Escalation: vlm_contextual_reasoner (Gemini/OpenRouter or Local Evidence Synthesizer)"]
    VLM --> V
    BUD -->|"No (Strict LOW Budget)"| BLK["Escalation Blocked: Emit Explicit Safety Abstention Warning"]
    BLK --> V

    V --> OUT["Assistive Wearable Output + Read Aloud + Baseline Comparison"]
    OUT --> DB[("SQLite Telemetry (a11yroute.db)")]

    classDef orchestration fill:#1d4ed8,stroke:#93c5fd,stroke-width:2px,color:#ffffff
    classDef perception fill:#0f766e,stroke:#5eead4,stroke-width:2px,color:#ffffff
    classDef decision fill:#b45309,stroke:#fcd34d,stroke-width:2px,color:#ffffff
    classDef escalation fill:#be123c,stroke:#fda4af,stroke-width:2px,color:#ffffff
    classDef verified fill:#047857,stroke:#6ee7b7,stroke-width:2px,color:#ffffff

    class U,P,R,B,PL,EX orchestration
    class T,Y,O perception
    class GATE,BUD decision
    class VLM,BLK escalation
    class V,OUT,DB verified

    style Perception fill:#0f172a,stroke:#38bdf8,stroke-width:2px,color:#ffffff
    linkStyle default stroke:#58a6ff,stroke-width:2px
```

---

## 3. Closed-Loop Escalation & Budgeting Logic

### Pre-Execution Routing Tiers (`backend/app/budget/manager.py`)

| Budget Tier    | Latency Ceiling | Cost Ceiling | Typical Behavior                                                                                                       |
| -------------- | --------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------- |
| **`low`**      | `250 ms`        | `2.0 u`      | Prunes VLM upfront and **blocks** runtime escalation with an explicit safety warning                                   |
| **`balanced`** | `800 ms`        | `5.0 u`      | Runs specialized perception (`YOLO` and/or `OCR`); allows runtime escalation on low confidence or safety-critical risk |
| **`high`**     | `2500 ms`       | `12.0 u`     | Permits upfront `VLM` escalation and full multimodal safety cascades (`9.3 u`)                                         |

### Runtime Confidence & Risk Gate (`backend/app/execution/engine.py`)

When `vlm_contextual_reasoner` was not already scheduled upfront, `ExecutionEngine` inspects real perception outputs before verification:

1. **Rule A (`low_vision_confidence`):** Triggers if the task requires spatial/object understanding, `yolov8n_detector` executed on an image, and either `object_count == 0` or `max(confidence) < 0.55`.
2. **Rule B (`low_ocr_confidence`):** Triggers if the task requires text extraction, `paddleocr_reader` executed on an image, and either `line_count == 0` or `avg_confidence < 0.78`.
3. **Rule C (`high_risk_verification`):** Triggers if `risk_score >= 0.70` (e.g., safety-critical medication dosing, street crossings, or degraded frames).

If any rule triggers:

- **Budget available:** `vlm_contextual_reasoner` is dynamically spliced into `plan.nodes` and `plan.edges` (`triggered_by_escalation = true`), executed, and verified.
- **Strict budget exhausted (`low` tier or tight explicit cap):** Escalation is **blocked** (`status = "blocked_by_budget"`), `escalation_blocked_by_budget = true` is persisted, and an uncertainty warning advises the user not to rely blindly on the low-confidence result.

The thresholds (`0.55`, `0.78`, `0.70`, and the offline obstacle floors) are hand-tuned values chosen for assistive-safety priorities. They are not learned from data; see Limitations below.

---

## 4. Empirical Benchmark Results (Fixed vs. Adaptive)

Executed via `POST /api/v1/benchmark/run` across all 8 curated scenarios in `benchmark_scenarios.json` on Apple Silicon (`arm64`, 8 GB RAM) with lazy singleton adapters warmed up for a steady-state comparison.

**What is being compared.** The *fixed all-stage baseline* runs every pipeline stage (`triage -> YOLOv8n -> OCR -> VLM`) on every input. It is **not** a cloud-only baseline. The VLM stage uses the configured Gemini/OpenRouter adapter when an API key is set, and otherwise the deterministic `local_evidence_synthesizer`. State which was active when you re-run the benchmark.

### Aggregate Summary

| Metric                                 | Fixed All-Stage Baseline | A11yRoute Adaptive | Delta / Savings                    |
| -------------------------------------- | ------------------------ | ------------------ | ---------------------------------- |
| **Total Actual Latency (8 scenarios)** | `1961.02 ms`             | `976.95 ms`        | **`984.07 ms` saved (`50.2%`)**    |
| **Average Latency per Task**           | `245.13 ms`              | `122.12 ms`        | **`50.2%` faster**                 |
| **Total Compute Cost Units**           | `74.4 u`                 | `38.0 u`           | **`36.4 u` saved (`48.9%`)**       |
| **Total ML Model Invocations**         | `22`                     | `13`               | **`9` calls avoided (`40.9%`)**    |
| **Runtime Escalation Rate**            | n/a                      | `25.0%` (`2/8`)    | Closed-loop recovery               |
| **Budget-Blocked Abstention Rate**     | n/a                      | `12.5%` (`1/8`)    | Strict budget respected            |
| **Safety Gate Compliance**             | n/a                      | `100.0%` (`8/8`)   | Zero unverified high-risk bypasses |

"Safety Gate Compliance" means the deterministic `safety_policy_verifier` accepted every plan. It is a self-check of the orchestration logic, not an independent measurement of detection or OCR accuracy.

### Per-Scenario Breakdown

| Scenario                   | Adaptive Pathway                 | Fixed vs. Adaptive Latency        | Fixed vs. Adaptive Cost    | ML Calls | Runtime Outcome                      |
| -------------------------- | -------------------------------- | --------------------------------- | -------------------------- | -------- | ------------------------------------ |
| `scn_01_indoor_obstacle`   | `fast_object_detection`          | `311.05` → `22.58 ms` (`-92.7%`)  | `9.3` → `1.3 u` (`-86.0%`) | `1 / 3`  | Fast path (YOLO only)                |
| `scn_02_medicine_label`    | `targeted_ocr_pipeline`          | `523.63` → `453.41 ms` (`-13.4%`) | `9.3` → `8.1 u` (`-12.9%`) | `2 / 3`  | High-risk escalated (`risk >= 0.70`) |
| `scn_03_exit_sign`         | `detect_then_read_cascade`       | `343.64` → `217.28 ms` (`-36.8%`) | `9.3` → `3.1 u` (`-66.7%`) | `2 / 3`  | YOLO + OCR cascade                   |
| `scn_04_low_light_blurry`  | `fast_object_detection`          | `146.06` → `17.73 ms` (`-87.9%`)  | `9.3` → `7.3 u` (`-21.5%`) | `2 / 3`  | Runtime escalated (`0` objects)      |
| `scn_05_urgent_low_budget` | `fast_object_detection`          | `130.34` → `17.26 ms` (`-86.8%`)  | `9.3` → `1.3 u` (`-86.0%`) | `1 / 3`  | Escalation blocked (`low` budget)    |
| `scn_06_night_crosswalk`   | `full_multimodal_safety_cascade` | `361.26` → `225.42 ms` (`-37.6%`) | `9.3` → `9.3 u` (`0.0%`)   | `3 / 3`  | Full safety cascade                  |
| `scn_07_complex_scene`     | `spatial_reasoning_escalation`   | `145.03` → `23.27 ms` (`-84.0%`)  | `9.3` → `7.3 u` (`-21.5%`) | `2 / 3`  | YOLO + VLM reasoning                 |
| `scn_08_text_only`         | `triage_only_fallback`           | `0.01` → `0.00 ms` (`-100.0%`)    | `9.3` → `0.3 u` (`-96.8%`) | `0 / 1`  | Text triage (`0` heavy models)       |

Escalated scenarios (for example `scn_02`) deliberately spend extra latency on verification. The savings come from the scenarios that exit locally.

> Reproduce these numbers in one click via the **Benchmark Lab** tab in the dashboard or `POST http://127.0.0.1:8000/api/v1/benchmark/run`, and download reports via `/api/v1/benchmark/export?format=json` (or `csv`).

### Measured vs. Modeled Numbers

| Kind | Where it appears | Basis |
| ---- | ---------------- | ----- |
| **Measured** | Benchmark tables above, per-step latencies, detections, OCR lines, confidences | Real local execution (`perf_counter()` timings, actual YOLOv8n / RapidOCR inference) |
| **Modeled (estimates)** | Dashboard "Standard Cloud" latency and cost-per-hour comparisons, all-day battery curve, "battery saved" percentages | Configured assumptions and the registry's abstract cost units, **not** measurements on smart-glasses hardware |

Modeled values illustrate the effect of skipping heavy models. They should not be read as measured battery life.

---

## 5. Quick-Start Setup & Verification

### Prerequisites

- Python `3.10+` (verified on Python `3.14.5`, macOS arm64)
- Node.js `20+` and `npm`

### Option A: One-Command Full-Stack Launch

```bash
chmod +x run_local.sh
./run_local.sh
```

- Frontend Dashboard: `http://127.0.0.1:5173`
- FastAPI Backend & Swagger Docs: `http://127.0.0.1:8000/docs`

### Option B: Manual Setup

```bash
# 1. Optional environment configuration (API keys are optional; local fallback works out-of-the-box)
cp .env.example .env

# 2. Backend dependencies & server
cd backend
python3 -m pip install -r requirements.txt
python3 -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

# 3. Frontend dependencies & dev server (new terminal)
cd frontend
npm install
npm run dev
```

### Running Tests & Production Build

```bash
# Backend unit + integration + benchmark suite
cd backend && python3 -m pytest -v

# Frontend TypeScript check + Vite build
cd frontend && npm run build
```

---

## 6. Limitations & Honest Scope

- **No labeled accuracy evaluation.** The benchmark measures latency, cost, and routing behavior on 8 curated scenarios. It does not report detection precision/recall or OCR accuracy on a labeled dataset.
- **Pretrained models, no fine-tuning.** YOLOv8n (COCO) and RapidOCR (PP-OCR) are used zero-shot. Training time is 0 hours.
- **Hand-tuned thresholds.** Confidence and risk thresholds were calibrated by hand for safety priority, not learned.
- **Laptop prototype.** Timings were measured on an Apple Silicon laptop with a webcam or uploaded images, not on smart-glasses hardware.
- **Small scenario suite.** Eight scenarios demonstrate the routing behavior and are not a statistical benchmark.

---

## 7. Third-Party Models, Libraries & Compliance Disclosure

### Models & Libraries Used

- **Object Detection (`yolov8n_detector`):** `ultralytics` (`YOLOv8n`, `6.2 MB` COCO 80-class weights, lazy-loaded on CPU/MPS).
- **Optical Character Recognition (`paddleocr_reader`):** `rapidocr_onnxruntime` + `onnxruntime` running bundled PP-OCR ONNX models locally (selected for clean Python `3.14` macOS `arm64` wheel compatibility where `paddlepaddle` lacks `cp314` wheels).
- **Contextual Reasoning (`vlm_contextual_reasoner`):** Optional free-tier REST adapters for Google Gemini (`GEMINI_API_KEY`) or OpenRouter (`OPENROUTER_API_KEY`), with automatic deterministic fallback to **`local_evidence_synthesizer`** grounded strictly in real YOLOv8n + RapidOCR outputs. The configured model name is set in `.env.example`.
- **Backend & Storage:** `FastAPI`, `Pydantic v2`, `Pillow`, `OpenCV` (`opencv-python-headless`), `httpx`, and Python's built-in `sqlite3` (`a11yroute.db` in WAL mode).
- **Frontend & Accessibility:** `React 18`, `TypeScript`, `Tailwind CSS`, `lucide-react`, `Three.js`, native Web Speech API (`speechSynthesis` / `SpeechRecognition`), `aria-live="polite"` announcements, and High-Contrast / Large-Text toggle.

### Licensing Note

The MIT License in this repository covers **this project's own code only**. Third-party components keep their own licenses. In particular, the Ultralytics YOLOv8 library and weights are distributed under the **AGPL-3.0** license (with a separate commercial license available from Ultralytics). Review the licenses of all dependencies before any commercial use.

### SNH'26 Transparency & AI-Assisted Engineering Disclosure

- **Measured results are real.** Detections, OCR text lines, confidence scores, latencies, and benchmark savings in Section 4 come from real local code execution. When no image is supplied or the budget blocks escalation, the system reports `missing_input` or `blocked_by_budget`. Estimated values are labeled as modeled (see "Measured vs. Modeled Numbers").
- **Independent prototype.** A11yRoute is an independent software orchestration prototype inspired by assistive-wearable workloads. It does **not** claim official hardware or SDK integration with SpectoV / DefXV devices.
- **AI-assisted development.** Software architecture, implementation, and test scaffolding were developed with AI-assisted engineering (Google Antigravity), as permitted by the SNH'26 Official Rules. The author reviewed, ran, and can explain the code, tests, builds, and live endpoint benchmarks.

---

## 8. License

This project's own code is licensed under the **MIT License**. See the [LICENSE](LICENSE) file. See the Licensing Note above for third-party components.
