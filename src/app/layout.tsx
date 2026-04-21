import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";
import { SkipToContent } from "@/components/layout/skip-to-content";
import { SRAnnouncerProvider } from "@/components/layout/sr-announcer";
import { ServiceWorkerRegister } from "@/components/pwa/sw-register";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "MasterAlp | Assessment Recovery & Learning Analytics",
    template: "%s | MasterAlp",
  },
  description:
    "AI-powered assessment recovery and mastery learning platform for higher education",
  metadataBase: new URL(
    process.env.NEXTAUTH_URL || "http://localhost:3000"
  ),
  openGraph: {
    title: "MasterAlp — Adaptive Learning Platform",
    description:
      "Diagnose learning gaps, deliver personalized remediation, and enable score recovery.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <meta name="application-name" content="MasterAlp" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="MasterAlp" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="theme-color" content="#09090b" />
        <link rel="apple-touch-icon" href="/icon-192.png" />
      </head>
      <body className="min-h-full font-sans bg-background text-foreground">
        <SkipToContent />
        <Providers>
          {children}
          <SRAnnouncerProvider />
        </Providers>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
