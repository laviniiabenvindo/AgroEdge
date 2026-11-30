import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import NetworkStatusBar from "@/components/NetworkStatusBar";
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
  title: "Agro Edge",
  description: "O AgroEdge é uma aplicação Full-Stack desenvolvida com foco no agronegócio, projetada para resolver um dos maiores desafios do trabalho em campo: a falta de conectividade.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <NetworkStatusBar />
        {children}
      </body>
    </html>
  );
}
