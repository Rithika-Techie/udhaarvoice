// ABOUTME: Defines root HTML layout and metadata for the UdhaarVoice web application.
// ABOUTME: Uses high-contrast mobile-first defaults without external font dependencies.
import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "UdhaarVoice — Voice Credit Notebook",
  description:
    "Multilingual voice-first digital credit notebook for small Indian shopkeepers. Works offline-first in your browser.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#0f766e",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full bg-slate-50 text-slate-900 font-sans">
        {children}
      </body>
    </html>
  );
}
