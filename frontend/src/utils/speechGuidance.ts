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

function isReadableOcrToken(raw: string): boolean {
  const cleaned = raw.trim();
  if (cleaned.length < 2 || cleaned.length > 80) return false;
  if (/^\d{1,4}[a-zA-Z]{0,3}$/.test(cleaned)) return true;
  if (/[bcdfghjklmnpqrstvwxyz]{6,}/i.test(cleaned)) return false;
  if (/[^a-zA-Z0-9\s.,:/\-'&()%+]/.test(cleaned)) return false;
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0) return false;
  const readableWords = words.filter(
    (w) => w.length <= 18 && (/[aeiouy]/i.test(w) || /\d/.test(w) || w.length <= 4)
  );
  return readableWords.length >= Math.ceil(words.length * 0.6);
}

function extractCleanOcr(ocr?: OcrOutput | null): string[] {
  if (!ocr || !ocr.lines || ocr.lines.length === 0) return [];
  return ocr.lines
    .filter((l) => l.confidence >= 0.68 && isReadableOcrToken(l.text))
    .map((l) => l.text.trim())
    .slice(0, 4);
}

function humanizeLabel(label: string, count: number): string {
  const normalized = label.toLowerCase();
  if (normalized === "person") {
    return count === 1 ? "1 pedestrian" : `${count} pedestrians`;
  }
  if (normalized === "bus") {
    return count === 1 ? "Bus" : `${count} buses`;
  }
  if (count === 1) {
    return `${normalized.charAt(0).toUpperCase()}${normalized.slice(1)}`;
  }
  return `${count} ${normalized}s`;
}

export function formatHumanSpokenGuidance(result: TaskExecutionResponse): string {
  const cleanOcr = extractCleanOcr(result.ocr_output);
  const detections = result.vision_output?.detections || [];

  if (detections.length > 0) {
    const counts = new Map<string, number>();
    for (const d of detections) {
      counts.set(d.label, (counts.get(d.label) || 0) + 1);
    }

    const sorted = Array.from(counts.entries()).sort((a, b) => {
      const aHaz = HAZARD_LABELS.has(a[0].toLowerCase()) ? 0 : 1;
      const bHaz = HAZARD_LABELS.has(b[0].toLowerCase()) ? 0 : 1;
      if (aHaz !== bHaz) return aHaz - bHaz;
      return b[1] - a[1];
    });

    const formatted = sorted
      .slice(0, 3)
      .map(([lbl, cnt]) => humanizeLabel(lbl, cnt));
    const joinedObjects =
      formatted.length === 1
        ? formatted[0]
        : `${formatted.slice(0, -1).join(", ")} and ${formatted[formatted.length - 1]}`;

    const hasHazard =
      sorted.some(([lbl]) => HAZARD_LABELS.has(lbl.toLowerCase())) ||
      result.risk.risk_level === "high" ||
      result.risk.risk_level === "critical";

    const prefix = hasHazard ? "Caution: " : "Ahead: ";
    const textMention =
      cleanOcr.length > 0 ? ` Text reads '${cleanOcr.join(" ")}'.` : "";
    const closing = hasHazard ? " Proceed carefully." : "";

    return `${prefix}${joinedObjects} detected ahead.${textMention}${closing}`;
  }

  if (result.ocr_output && result.ocr_output.line_count > 0) {
    if (cleanOcr.length > 0) {
      return `Label reads: ${cleanOcr.join(". ")}.`;
    }
    return "Text detected on the label, but lighting or focus is slightly unclear. Hold steady and move closer.";
  }

  const vlmText = result.vlm_output?.assistive_response?.trim();
  if (
    vlmText &&
    result.vlm_output?.provider_mode !== "local_evidence_synthesizer" &&
    !/^(Visual scan detected|Fast-path)/i.test(vlmText)
  ) {
    return vlmText;
  }

  if (result.plan.escalation_blocked_by_budget) {
    return "Caution: Lighting is unclear and Battery Saver paused Cloud AI. Move slowly and verify ahead before stepping.";
  }

  if (result.plan.escalated_at_runtime) {
    return "Caution: Scene is dim or unclear with no obstacles confirmed yet. Move slowly and proceed carefully.";
  }

  return result.assistive_response || "Scene analyzed. Proceed carefully.";
}

