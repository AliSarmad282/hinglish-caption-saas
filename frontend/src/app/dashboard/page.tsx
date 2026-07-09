import { redirect } from "next/navigation";
import { getBackendHealth } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";
import { LogoutButton } from "./logout-button";
import { UploadVideo } from "./upload-video";
import { VideoList, type VideoRow } from "./video-list";
import { VideoStatusListener } from "./video-status-listener";

export default async function DashboardPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Middleware already guards this route, but double-check here too --
  // a Server Component should never trust it was reached correctly.
  if (!user) {
    redirect("/login");
  }

  let backendStatus: "online" | "offline" = "offline";
  let backendMessage = "Could not reach the backend.";

  try {
    const health = await getBackendHealth();
    backendStatus = health.status === "ok" ? "online" : "offline";
    backendMessage = `Connected to "${health.service}"`;
  } catch {
    backendStatus = "offline";
    backendMessage =
      "Backend is not reachable. Make sure the FastAPI server is running.";
  }

  // Milestone 15: embed each video's captions row (if any) so the list
  // can offer re-download of the .srt without a page navigation --
  // caption_data is small jsonb, cheap to pull in with the main query.
  const { data: videos } = await supabase
    .from("videos")
    .select(
      "id, original_video_url, exported_video_url, thumbnail_url, status, error_message, created_at, captions(caption_data)"
    )
    .order("created_at", { ascending: false });

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col gap-8 px-6 py-12">
      <VideoStatusListener userId={user.id} />
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Dashboard
          </h1>
          <p className="text-sm text-muted-foreground">{user.email}</p>
        </div>
        <LogoutButton />
      </header>

      <section className="rounded-lg border border-border p-5">
        <div className="flex items-center gap-2">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              backendStatus === "online" ? "bg-emerald-500" : "bg-red-500"
            }`}
          />
          <p className="text-sm font-medium">
            Backend status: {backendStatus}
          </p>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{backendMessage}</p>
      </section>

      <UploadVideo />

      <VideoList videos={(videos as unknown as VideoRow[] | null) ?? []} userId={user.id} />
    </main>
  );
}
