import { apiPath, buildRequestHeaders, readErrorMessage, AUTH_RECHECK_EVENT } from "../services/api/client";

export type AdmissionMode = "manual" | "google_sheet";
export type GoogleAdmissionStatus = {
  configured: boolean;
  valid: boolean;
  checked_at: number | null;
  expires_at: number | null;
  allowed_count: number | null;
  ignored_count: number | null;
  status: "unconfigured" | "unchecked" | "valid" | "expired" | "error";
  message?: string;
};
export type AdmissionPolicy = {
  mode: AdmissionMode;
  google: GoogleAdmissionStatus;
  manual: { whitelist_enabled: boolean; whitelist_count: number };
};
export type AdmissionPreview = AdmissionPolicy & { preview_hash: string | null };
export const admissionModeLabels: Record<AdmissionMode, string> = {
  manual: "Ручной список",
  google_sheet: "Доступ Google к таблице",
};

const path = "/admin/admission-policy";
// This control only handles aggregate counts; the confirmation proof remains
// in the component, not shared debug logs or other storage.
async function admissionRequest<T>(suffix: string, method: "GET" | "POST" | "PUT", body?: unknown): Promise<T> {
  const response = await fetch(apiPath(path + suffix), {
    credentials: "include",
    cache: "no-store",
    method,
    headers: buildRequestHeaders({ "Content-Type": "application/json" }),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event(AUTH_RECHECK_EVENT));
    throw new Error(await readErrorMessage(response));
  }
  return response.json();
}
export const readAdmissionPolicy = () => admissionRequest<AdmissionPolicy>("", "GET");
export const previewGoogleAdmission = () => admissionRequest<AdmissionPreview>("/preview", "POST", {});
export const switchAdmissionPolicy = (mode: AdmissionMode, proof?: string) =>
  admissionRequest<AdmissionPolicy>("", "PUT", mode === "manual"
    ? { mode }
    : { mode, preview_hash: proof, confirm: true });

export function epochMs(value: number | null): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  return value >= 1e12 ? value : value * 1000;
}
export function freshGoogleProof(preview: AdmissionPreview | null, now: number): boolean {
  if (typeof preview?.preview_hash !== "string" || !preview.preview_hash) return false;
  const google = preview.google;
  const expires = epochMs(google.expires_at);
  return google.configured && google.valid && google.status === "valid" && expires !== null && expires > now &&
    epochMs(google.checked_at) !== null && Number.isInteger(google.allowed_count) && (google.allowed_count ?? -1) >= 0;
}
export function dateLabel(value: number | null): string {
  const ms = epochMs(value);
  return ms === null ? "—" : new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short" }).format(new Date(ms));
}
export function safeAdmissionMessage(text: string | undefined) {
  // Aggregate endpoint must never display unrelated email identities (even if
  // a provider unexpectedly embeds one in its error string).
  return (text || "").replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[почта скрыта]");
}
