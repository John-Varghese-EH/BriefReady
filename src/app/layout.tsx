import type { Metadata, Viewport } from "next";
import {
  Instrument_Serif,
  JetBrains_Mono,
  Plus_Jakarta_Sans,
} from "next/font/google";
import { headers } from "next/headers";
import { Analytics } from "@vercel/analytics/next";
import { getAppUrl } from "@/domain/app-url";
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

const APP_URL = getAppUrl();

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  applicationName: "BriefReady",
  authors: [{ name: "Zekoy Labs", url: APP_URL }],
  creator: "John Varghese (J0X)",
  publisher: "Zekoy Labs",
  category: "productivity",
  title: {
    default: "BriefReady: Evidence-First Project Brief Compiler",
    template: "%s | BriefReady",
  },
  description:
    "Turn raw WhatsApp chats, emails, screenshots, and voice notes into quote-grounded project briefs. Verbatim quote verification, local PII masking, scope drift diffs, and zero server storage.",
  keywords: [
    "BriefReady",
    "Zekoy Labs",
    "evidence-first project brief compiler",
    "project brief compiler",
    "freelance scope audit",
    "scope creep detector",
    "change order generator",
    "requirements verification",
    "client brief generator",
    "WhatsApp chat to project brief",
    "zero-retention PII masking",
    "BYOK AI workspace",
    "Gemini project brief tool",
    "Groq brief analyzer",
  ],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: APP_URL,
    siteName: "BriefReady",
    title: "BriefReady: Evidence-First Project Brief Compiler",
    description:
      "Turn vague client messages into verified project briefs. Every confirmed spec is anchored to a verbatim quote with local PII protection.",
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
      "Turn vague client messages into verified project briefs with verbatim quote verification, scope drift diffs, and local PII masking.",
    images: ["/og-image.jpg"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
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
  // Read request nonce header so Next.js dynamically binds per-request CSP nonces
  await headers();

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${instrumentSerif.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-canvas text-ink selection:bg-accent selection:text-accent-ink">
        <GlassShell>{children}</GlassShell>
        {process.env.VERCEL === "1" && <Analytics />}
      </body>
    </html>
  );
}
