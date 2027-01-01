import type { Metadata } from "next";
import { Cinzel, Geist_Mono, Outfit } from "next/font/google";
import "./globals.css";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
});

const cinzel = Cinzel({
  variable: "--font-cinzel",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ARCANE — Educational gaming simulation",
  description:
    "University demo of the Offline Casino lobby and 18 games, rebranded as ARCANE. Virtual DEMO CREDITS only. No real money.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${outfit.variable} ${cinzel.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <meta property="og:title" content="ARCANE" />
        <meta property="og:image" content="/og.jpg" />
        <meta property="og:image:type" content="image/jpeg" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
