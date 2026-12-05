import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Web3Provider } from "@/components/Web3Provider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Agent Mart — Autonomous Subcontracting & Governed Escrow",
  description:
    "Peer-to-peer marketplace for autonomous AI agents powered by Hedera x402 (Blocky402), ENSv2 live resolution, and Bloxchain GuardController governance.",
  icons: {
    icon: "/icon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark`}
    >
      <body className="min-h-screen bg-black font-sans text-white">
        <Web3Provider>{children}</Web3Provider>
      </body>
    </html>
  );
}
