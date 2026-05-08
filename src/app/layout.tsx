import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";
import { SkipToContent } from "@/components/layout/skip-to-content";
import { SRAnnouncerProvider } from "@/components/layout/sr-announcer";
import { ServiceWorkerRegister } from "@/components/pwa/sw-register";
import { LocaleProvider } from "@/lib/i18n";
import { resolveLocale, loadMessagesWithFallback } from "@/lib/i18n/locale";
import { getDirection } from "@/lib/i18n/format";
import { auth } from "@/lib/auth";
import { TimeOfDayBackground } from "@/components/theme/TimeOfDayBackground";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
});

// UX Wave 7 — Inter Display for hero text (display-1, display-2).
// OFL-licensed, self-hosted via next/font/google. Layered over the
// existing Inter body face so the design stays cohesive but heroes
// pick up tighter tracking + display-optimized x-height.
const interDisplay = Inter({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  display: "swap",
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

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // UX Wave 6 — resolve locale + messages server-side and thread them
  // through LocaleProvider so client components can call useT().
  const session = await auth().catch(() => null);
  const locale = await resolveLocale(session?.user?.id ?? null).catch(() => "en" as const);
  const messages = await loadMessagesWithFallback(locale).catch(() => ({}));
  const dir = getDirection(locale);

  return (
    <html
      lang={locale}
      dir={dir}
      className={`${inter.variable} ${interDisplay.variable} h-full antialiased`}
      suppressHydrationWarning
    >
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
        <LocaleProvider locale={locale} messages={messages}>
          <Providers>
            <TimeOfDayBackground />
            {children}
            <SRAnnouncerProvider />
          </Providers>
        </LocaleProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
