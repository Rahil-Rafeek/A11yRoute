# A11yRoute — 3-Minute Live Demo Script & Technical Judge Defense Guide

This guide equips presenters for the SpectoV National Hackathon (`SNH-AI-02: NeuroRoute`) 3-minute live demo and technical Q&A.

---

## Part 1: 3-Minute Live Demo Script

**Preparation before recording / presenting:**
1. Run `./run_local.sh` and open `http://127.0.0.1:5173`.
2. Ensure the **Live Routing** tab is open and **High Contrast** is off initially (we will toggle it live at the end).

### 0:00 – 0:30 | Hook & Architecture Overview
- **Say:** *"Assistive wearables for blind and low-vision users cannot afford to run heavy Vision-Language Models on every frame—it drains battery and delays hazard warnings. A11yRoute solves SNH-AI-02 with closed-loop adaptive inference: it profiles complexity, risk, and budget first, runs only the minimal perception stages needed, and dynamically escalates to contextual reasoning only when runtime confidence drops."*
- **Show:** Briefly point to the **Model & Component Registry** (`5 executable / 0 configured`), highlighting local YOLOv8n, PP-OCR ONNX, and VLM with local evidence fallback.

### 0:30 – 1:10 | Demo 1: Fast-Path Skip (`street_bus.jpg`)
- **Click:** Preset **"Street Bus & Obstacles"** (loads `street_bus.jpg`, `outdoor`, `balanced` budget).
- **Click:** **"Route & Run Real Inference"**.
- **Point Out:**
  - Pathway: **`fast_object_detection`** (`YOLOv8n` executed; `paddleocr_reader` and `vlm_contextual_reasoner` **Pruned / Skipped**).
  - Real detections: `bus` (`87%`) and `person` (`83–87%`) with bounding boxes and **Estimated vs. Actual Measured Latency**.
  - **Baseline Comparison Bar:** `86.0%` cost saved (`1.3 u` vs `9.3 u` fixed baseline).
  - **Click:** **"Read Aloud (Web Speech)"** on the Assistive Wearable Output Card so judges hear real spoken audio output.

### 1:10 – 1:45 | Demo 2: Targeted OCR + High-Risk Verification (`medicine_label.png`)
- **Click:** Preset **"Medicine Label Read"** (`document`, `safety_critical=true`, `balanced` budget).
- **Click:** **"Route & Run Real Inference"**.
- **Point Out:**
  - `yolov8n_detector` is **skipped** because reading a prescription label does not require COCO object bounding boxes.
  - **PP-OCR Real Extracted Text** shows the real extracted lines (`AMOXICILLIN 500MG`, `TAKE 1 CAPSULE EVERY 12 HOURS`, `EXPIRES: 12/2027`).
  - Because `safety_critical=true` pushes `risk_score` to `0.70`, Rule C (`high_risk_verification`) escalates verification cleanly and `safety_policy_verifier` satisfies the safety gate.

### 1:45 – 2:25 | Demo 3: Low-Confidence Runtime Escalation vs. Budget-Blocked Abstention (`blurry_dark_frame.png`)
- **Click:** Preset **"Blurry Escalation"** (`low_light=true`, `motion_blur=true`, `balanced` budget) -> **Submit**.
  - **Point Out:** `YOLOv8n` finds `0` objects (`low_vision_confidence`), so the **Runtime Confidence Gate** dynamically splices `vlm_contextual_reasoner` (`ESCALATED AT RUNTIME` amber pulsing badge) and produces an evidence-grounded warning instead of silent failure.
- **Click:** Preset **"Low-Budget Blocked"** (`low` budget `250 ms / 2.0 u`) -> **Submit**.
  - **Point Out:** `YOLOv8n` runs in ~`20 ms`, triggers `low_vision_confidence`, and the budget gate **blocks VLM escalation** (`BLOCKED BY BUDGET` rose badge) while emitting an explicit uncertainty warning (*"Do not rely blindly on this output"*).

### 2:25 – 3:00 | Demo 4: Benchmark Lab & Assistive Accessibility Polish
- **Click:** **"Benchmark Lab"** tab -> **"Run Live Benchmark Suite"**.
  - **Point Out:** Real measured side-by-side Fixed vs. Adaptive charts across 8 scenarios (`50.2%` latency saved, `48.9%` compute cost saved, `40.9%` fewer ML model calls, `100%` safety gate compliance), plus **Export JSON / CSV**.
- **Click:** **"High Contrast"** toggle in the top header.
  - **Say:** *"Because A11yRoute serves assistive technology, the dashboard itself supports High-Contrast Large-Text mode, keyboard navigation, ARIA live announcements, and Web Speech audio readout."*

---

## Part 2: Top 8 Technical Judge Q&A

1. **How does A11yRoute differ from a static rule-based router or simple classifier?**  
   A static router makes one decision before running any model. A11yRoute is **closed-loop**: `AdaptiveRoutingPlanner` selects the initial minimal DAG, `ExecutionEngine` runs lightweight perception first, inspects **actual runtime outputs** (`object_count`, `max_confidence < 0.55`, OCR `avg_confidence < 0.78`, `risk_score >= 0.70`), and dynamically splices `vlm_contextual_reasoner` into the DAG—or blocks it under strict `low` budget with an uncertainty warning.

2. **Why not just use a single multimodal VLM for everything?**  
   Running a VLM on every frame costs `9.3` units (`~950+ ms` API/compute latency) even for clear obstacle checks where local YOLOv8n finishes in `~20 ms` (`1.3` units). Our 8-scenario benchmark proves adaptive routing saves `50.2%` total latency and `48.9%` compute cost while maintaining `100%` safety gate compliance.

3. **How do you prevent fabricated outputs when no VLM API key is configured or offline?**  
   If `GEMINI_API_KEY` or `OPENROUTER_API_KEY` is unset, rate-limited, or offline, `VlmReasonerAdapter` automatically falls back to `local_evidence_synthesizer`. It synthesizes guidance **strictly** from actual YOLOv8n detections, RapidOCR lines, and risk flags, computes an evidence-grounded confidence score (never hardcoded to `0.99`), and labels `provider_mode="local_evidence_synthesizer"` transparently.

4. **Why did you use `rapidocr_onnxruntime` instead of `paddlepaddle`?**  
   During environment verification on Python `3.14.5` (`arm64` macOS), `paddlepaddle` had no compatible PyPI wheels (`cp314` missing). `rapidocr_onnxruntime` (`1.2.3`) + `onnxruntime` (`1.32.0`) runs the exact PP-OCR ONNX models natively on `cp314-macosx_14_0_arm64` with fast initialization and minimal RAM.

5. **How did you ensure fairness between Fixed Baseline and Adaptive measurements in BenchmarkRunner?**  
   Both pipelines share the same lazy singleton adapters and run a tiny `64×64` warmup pass before timing the 8 scenarios, eliminating unfair first-call cold-start bias (`~460–1280 ms` one-time MPS/model initialization) so the comparison measures true steady-state inference latency.

6. **How does A11yRoute run smoothly on an 8 GB RAM Apple Silicon Mac?**  
   YOLOv8n (`6.2 MB`) and RapidOCR ONNX are loaded **lazily** on first use via thread-safe singletons, heavy multi-GB local VLMs are avoided, uploaded images are validated and decoded safely in memory (max `10 MB`, no leaked temp files), and telemetry persists in lightweight SQLite (`WAL` mode).

7. **What happens if a low-confidence detection occurs when the device is in `low` battery/budget mode?**  
   A11yRoute never silently violates the budget and never hides uncertainty. When `BudgetTier.LOW` (`250 ms / 2.0 u`) blocks runtime escalation, the stage is marked `blocked_by_budget` and an explicit `Safety Warning` advises the user not to rely blindly on the low-confidence output.

8. **How does A11yRoute complement assistive wearables such as DefXV?**  
   A11yRoute is an independent software orchestration prototype designed around assistive-wearable constraints (low-latency obstacle alerts, prescription/sign reading, audio readout via Web Speech, and power-aware budget tiers) and can sit cleanly behind any wearable companion app or edge gateway via its FastAPI REST endpoints (`/api/v1/tasks/route-with-image`).
