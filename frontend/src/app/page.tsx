import Link from "next/link";

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 px-6 text-center">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
        Hinglish Caption Studio
      </h1>
      <p className="max-w-xl text-muted-foreground">
        Upload a video, get a clean Roman Urdu / Hinglish transcript, and
        export polished captions &mdash; no translation, just clarity.
      </p>
      <div className="flex items-center gap-3">
        <Link
          href="/signup"
          className="rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90"
        >
          Sign up
        </Link>
        <Link
          href="/login"
          className="rounded-md border border-border px-5 py-2.5 text-sm font-medium hover:bg-muted"
        >
          Log in
        </Link>
      </div>
    </main>
  );
}
