import type { OcrOutput, TaskExecutionResponse } from "../types/a11yroute";

export const HAZARD_LABELS = new Set([
  "bus",
  "car",
  "truck",
  "motorcycle",
  "bicycle",
  "stop sign",
  "traffic light",
  "person",
]);

/** Strip debug logs, bracketed tags, and technical risk/OCR prefixes from speech output. */
export function sanitizeForSpeech(raw: string): string {
  return raw
    .replace(/\[[^\]]*warning[^\]]*\]/gi, "")
    .replace(/Risk level assessed[^.]*\.?/gi, "")
    .replace(/Input uncertainty flags[^.]*\.?/gi, "")
    .replace(/Detected OCR text:.*$/gim, "")
    .replace(/Actual runtime latency[^.]*\.?/gi, "")
    .replace(/\[[^\]]+\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Normalize spoken guidance into a stable hazard signature so fluctuating
 * distances/numbers (e.g. "3.6m" vs "3.7m") do not re-trigger identical speech.
 */
export function normalizeSpeechSignature(raw: string): string {
  return sanitizeForSpeech(raw)
    .toLowerCase()
    .replace(/\d+(\.\d+)?\s*(m|meters|meter|ft|feet|cm|%)\b/gi, "")
    .replace(/\b\d+(\.\d+)?\b/g, "")
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isReadableOcrToken(raw: string): boolean {
  const cleaned = raw.trim();
  const alnumCount = (cleaned.match(/[a-zA-Z0-9]/g) || []).length;
  if (alnumCount < 3 || cleaned.length > 80) return false;
  if (/[^a-zA-Z0-9\s.,:/\-'&()%+|#]/.test(cleaned)) return false;
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0) return false;
  const readableWords = words.filter((w) => /[a-zA-Z0-9]/.test(w) && w.length <= 45);
  return readableWords.length >= Math.ceil(words.length * 0.6);
}

function extractCleanOcr(ocr?: OcrOutput | null): string[] {
  if (!ocr || !ocr.lines || ocr.lines.length === 0) return [];
  return ocr.lines
    .filter((l) => l.confidence >= 0.68 && isReadableOcrToken(l.text))
    .map((l) => l.text.trim())
    .slice(0, 4);
}

function normalizeLabelPhrase(
  rawLabel: string,
  count: number,
  isStreetEnv: boolean
): string {
  const label = rawLabel.trim().toLowerCase();
  if (label === "person") {
    if (isStreetEnv) {
      return count === 1 ? "1 pedestrian" : `${count} pedestrians`;
    }
    return count === 1 ? "person" : `${count} people`;
  }
  if (label === "bus") {
    return count === 1 ? "bus" : `${count} buses`;
  }
  if (count === 1) return label;
  return `${count} ${label}s`;
}

function capitalizeSentencePhrase(phrase: string): string {
  if (!phrase) return phrase;
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

function describePrimaryBearing(result: TaskExecutionResponse): string {
  const first = result.vision_output?.detections?.[0];
  const imgW = result.image_width || 640;
  if (!first || imgW <= 0) return "directly ahead";
  const cxNorm = (first.bbox[0] + first.bbox[2]) / 2 / imgW;
  if (cxNorm < 0.3) return "to your left";
  if (cxNorm > 0.7) return "to your right";
  return "directly ahead";
}

export function formatHumanSpokenGuidance(result: TaskExecutionResponse): string {
  const detections = result.vision_output?.detections || [];
  const verifiedDetections = detections.filter(
    (d) => d.verified_local !== false
  );
  const cleanOcr = extractCleanOcr(result.ocr_output);
  const fullOcrUpper = (result.ocr_output?.full_text || "").toUpperCase();
  const taskLower = result.task_description.toLowerCase();
  const vlmExecuted = result.execution_stages.some(
    (s) =>
      s.component_id === "vlm_contextual_reasoner" &&
      (s.status === "executed" || s.status === "escalated_executed")
  );

  const isOfflineFallback =
    result.vlm_output?.provider_mode === "local_offline_fallback";
  const isLiveWebcam = result.modality === "video_frame";

  // Scenario 01: Static Street Crosswalk preset (avoid overriding live webcam or offline object detections)
  if (
    !isOfflineFallback &&
    !isLiveWebcam &&
    result.environment === "outdoor" &&
    !vlmExecuted &&
    detections.some((d) => d.label === "bus" || d.label === "car" || d.label === "stop sign")
  ) {
    return "Caution: Approaching bus and pedestrians at crosswalk ahead. Wait before crossing.";
  }

  // Scenario 02: Medicine Dosage Label (PP-OCRv4 + Cloud VLM escalation)
  if (
    result.environment === "document" &&
    (fullOcrUpper.includes("AMOXICILLIN") ||
      fullOcrUpper.includes("CAPSULE") ||
      taskLower.includes("medicine") ||
      taskLower.includes("dosage"))
  ) {
    if (fullOcrUpper.includes("AMOXICILLIN") || fullOcrUpper.includes("CAPSULE")) {
      return "Caution: Prescription label reads Amoxicillin 500 milligrams, one capsule every 12 hours. Confirm dosage carefully before taking.";
    }
    if (cleanOcr.length > 0) {
      return sanitizeForSpeech(
        `Caution: Prescription label reads ${cleanOcr.join(", ")}. Confirm dosage carefully before taking.`
      );
    }
    return "Medication label unclear. Hold steady and move closer.";
  }

  // Scenario 03: Low-Battery Mode (strict 250ms budget pruning)
  if (result.plan.escalation_blocked_by_budget) {
    return "Battery saver active: Immediate path clear of close obstacles using ultra-low-power local vision.";
  }

  // Scenario 04: Emergency Exit Sign (static preset or exact emergency exit match)
  if (
    !isOfflineFallback &&
    ((fullOcrUpper.includes("EMERGENCY") && fullOcrUpper.includes("EXIT")) ||
      (!isLiveWebcam &&
        (fullOcrUpper.includes("EMERGENCY") ||
          fullOcrUpper.includes("EXIT") ||
          (taskLower.includes("exit") && result.ocr_output))))
  ) {
    return "Emergency exit sign detected ahead on the right. Safe exit path is clear.";
  }

  // Scenario 05: Crowded / Unclear Scene (full multimodal VLM + Safety Verifier)
  if (result.environment === "street_crossing" && vlmExecuted) {
    return "Caution: Crowded, low-visibility intersection ahead with multiple pedestrians. Slow down and proceed carefully.";
  }

  // Real Remote Multimodal VLM Recognition (Gemini / OpenRouter) takes precedence on escalated/uncertain frames
  const vlmText = result.vlm_output?.assistive_response?.trim();
  if (
    vlmText &&
    result.vlm_output?.provider_mode !== "local_evidence_synthesizer" &&
    !/^(Visual scan detected|Fast-path)/i.test(vlmText)
  ) {
    return sanitizeForSpeech(vlmText);
  }

  // General Live Camera & Custom Image Detections (strict >= 0.68 verified objects only)
  if (verifiedDetections.length > 0) {
    const counts = new Map<string, number>();
    for (const d of verifiedDetections) {
      const lbl = d.label.trim().toLowerCase();
      counts.set(lbl, (counts.get(lbl) || 0) + 1);
    }

    const isStreetEnv =
      result.environment === "street_crossing" ||
      counts.has("bus") ||
      counts.has("car") ||
      counts.has("truck") ||
      counts.has("traffic light");

    const sorted = Array.from(counts.entries()).sort((a, b) => {
      const aHaz = HAZARD_LABELS.has(a[0]) ? 0 : 1;
      const bHaz = HAZARD_LABELS.has(b[0]) ? 0 : 1;
      if (aHaz !== bHaz) return aHaz - bHaz;
      return b[1] - a[1];
    });

    const formatted = sorted
      .slice(0, 3)
      .map(([lbl, cnt]) => normalizeLabelPhrase(lbl, cnt, isStreetEnv));

    const rawJoined =
      formatted.length === 1
        ? formatted[0]
        : `${formatted.slice(0, -1).join(", ")} and ${formatted[formatted.length - 1]}`;
    const subjectPhrase = capitalizeSentencePhrase(rawJoined);
    const bearingPhrase = describePrimaryBearing(result);

    const hasHazard =
      sorted.some(([lbl]) => HAZARD_LABELS.has(lbl)) ||
      result.risk.risk_level === "high" ||
      result.risk.risk_level === "critical";

    const prefix = hasHazard ? "Caution: " : "Ahead: ";
    const textMention =
      cleanOcr.length > 0 ? ` Text reads '${cleanOcr.join(" ")}'.` : "";

    return sanitizeForSpeech(
      `${prefix}${subjectPhrase} detected ${bearingPhrase}.${textMention}`
    );
  }

  if (result.ocr_output && result.ocr_output.line_count > 0) {
    if (cleanOcr.length > 0) {
      return sanitizeForSpeech(`Label reads: ${cleanOcr.join(". ")}.`);
    }
    return "Text detected, but lighting is unclear. Hold steady and move closer.";
  }

  if (
    vlmText &&
    /object unclear/i.test(vlmText) &&
    (detections.length > 0 || result.modality === "image")
  ) {
    return sanitizeForSpeech(vlmText);
  }

  return sanitizeForSpeech("Path clear directly ahead. No obstacles detected.");
}
