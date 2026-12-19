import type { Metadata, Viewport } from "next";
import {
  Instrument_Serif,
  JetBrains_Mono,
  Plus_Jakarta_Sans,
} from "next/font/google";
import { headers } from "next/headers";
import { GlassShell } from "@/components/GlassShell";
import "./globals.css";

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: ["400"],
  style: ["normal", "italic"],
  variable: "--font-instrument-serif",
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F9F8F6" },
    { media: "(prefers-color-scheme: dark)", color: "#141413" },
  ],
};

const APP_URL =
  process.env.NEXT_PUBLIC_APP_URL?.trim() ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : "http://localhost:3099");

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: {
    default: "BriefReady: Evidence-First Project Brief Compiler",
    template: "%s | BriefReady",
  },
  description:
    "Compile raw WhatsApp chats, emails, and client notes into quote-grounded project briefs with verbatim quote verification, local PII protection, and prioritized client questions.",
  keywords: [
    "project brief compiler",
    "freelance scope audit",
    "requirements verification",
    "client brief generator",
    "scope creep prevention",
    "BYOK AI workspace",
  ],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: "/",
    siteName: "BriefReady",
    title: "BriefReady: Evidence-First Project Brief Compiler",
    description:
      "Turn vague client messages into verified project briefs. Every confirmed spec is anchored to a verbatim quote.",
    images: [
      {
        url: "/og-image.jpg",
        width: 1200,
        height: 630,
        type: "image/jpeg",
        alt: "BriefReady: Evidence-First Project Brief Compiler",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "BriefReady: Evidence-First Project Brief Compiler",
    description:
      "Turn vague client messages into verified project briefs with verbatim quote verification and local PII masking.",
    images: ["/og-image.jpg"],
  },
  robots: {
    index: true,
    follow: true,
  },
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
  appleWebApp: {
    capable: true,
    title: "BriefReady",
    statusBarStyle: "default",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html
      lang="en"
      suppressHydrationWarning
      data-nonce={nonce}
      className={`${instrumentSerif.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-canvas text-ink selection:bg-accent selection:text-accent-ink">
        <GlassShell>{children}</GlassShell>
      </body>
    </html>
  );
}
