import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";

export const metadata: Metadata = {
  title: "Hinglish Caption Studio",
  description:
    "Turn messy Roman Urdu / Hinglish speech into clean, readable video captions.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // suppressHydrationWarning: ThemeProvider sets the `dark` class on
    // the client after checking localStorage, which legitimately
    // differs from this server-rendered markup for a frame.
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Caption styling's font-family picker (Fonts section, Text
            tab) offers Inter/Poppins/Montserrat/Roboto/Noto Sans, but
            none of those are real system fonts -- without loading them
            here, every choice except Arial silently fell back to the
            browser default and looked like nothing had changed. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;700&family=Poppins:wght@400;500;700&family=Montserrat:wght@400;500;700&family=Roboto:wght@400;500;700&family=Noto+Sans:wght@400;500;700&display=swap"
        />
      </head>
      <body className="min-h-screen antialiased">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
