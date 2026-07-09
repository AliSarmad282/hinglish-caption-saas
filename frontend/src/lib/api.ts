const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export interface HealthResponse {
  status: string;
  service: string;
}

/**
 * Calls the FastAPI backend's health check endpoint.
 * Used on the dashboard to confirm frontend <-> backend communication.
 */
export async function getBackendHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_URL}/api/health`, {
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Backend health check failed: ${res.status}`);
  }

  return res.json();
}

export interface DashboardSummary {
  database_connected: boolean;
  total_projects: number;
  projects: unknown[];
}

/**
 * Calls the protected dashboard summary endpoint, passing the user's
 * Supabase access token so the backend can verify who's asking.
 */
export async function getDashboardSummary(
  accessToken: string
): Promise<DashboardSummary> {
  const res = await fetch(`${API_URL}/api/dashboard/summary`, {
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    throw new Error(`Dashboard summary request failed: ${res.status}`);
  }

  return res.json();
}

/**
 * Kicks off Milestone 4's audio extraction for a video the caller
 * owns. Fire-and-forget from the UI's perspective -- the backend
 * processes it in the background and the dashboard picks up the
 * resulting status change via Realtime.
 */
export async function startAudioExtraction(
  videoId: string,
  accessToken: string
): Promise<void> {
  const res = await fetch(`${API_URL}/api/videos/${videoId}/extract-audio`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(
      body.detail ?? `Failed to start audio extraction: ${res.status}`
    );
  }
}

/**
 * Kicks off Milestone 13's captioned-video export for a video the
 * caller owns. Fire-and-forget from the UI's perspective -- the
 * backend burns captions into the video in the background and the
 * video detail page picks up the resulting status change (and the
 * exported file, once done) via Realtime.
 */
export async function startVideoExport(
  videoId: string,
  accessToken: string
): Promise<void> {
  const res = await fetch(`${API_URL}/api/videos/${videoId}/export-video`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(
      body.detail ?? `Failed to start video export: ${res.status}`
    );
  }
}
