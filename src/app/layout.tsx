import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { PwaAndThemeProvider } from "@/components/pwa-provider";

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-sans-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono-jetbrains",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: {
    default: "CulinaLedger — Sistem Akuntansi & Manajemen Usaha Kuliner UMKM",
    template: "%s | CulinaLedger",
  },
  description:
    "Aplikasi akuntansi terintegrasi SAK EMKM untuk UMKM kuliner: Kasir POS, Resep & HPP Otomatis, Persediaan Bahan Baku, Pembelian, Kas/Bank, dan 12 Laporan Keuangan.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "CulinaLedger",
  },
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#0F2942",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" suppressHydrationWarning>
      <body className={`${plusJakarta.variable} ${jetbrainsMono.variable} antialiased`}>
        <PwaAndThemeProvider>{children}</PwaAndThemeProvider>
      </body>
    </html>
  );
}
