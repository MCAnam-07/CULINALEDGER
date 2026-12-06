"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ShoppingCart,
  UtensilsCrossed,
  ChefHat,
  Package,
  Truck,
  Receipt,
  Wallet,
  Landmark,
  BookOpenCheck,
  FileBarChart2,
  Building2,
  Settings,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  Download,
  Clock,
} from "lucide-react";
import { cn } from "@/components/ui/primitives";
import { useAppPreferences } from "@/components/pwa-provider";
import { formatDateTimeID } from "@/lib/format";

const NAV_GROUPS = [
  {
    title: "Utama & Kasir",
    items: [
      { href: "/dashboard", label: "Dashboard Usaha", icon: LayoutDashboard },
      { href: "/pos", label: "Kasir (POS)", icon: ShoppingCart },
    ],
  },
  {
    title: "Operasional Kuliner",
    items: [
      { href: "/products", label: "Menu & Produk", icon: UtensilsCrossed },
      { href: "/recipes", label: "Manajemen Resep & HPP", icon: ChefHat },
      { href: "/inventory", label: "Persediaan Bahan", icon: Package },
      { href: "/purchases", label: "Pembelian & Pemasok", icon: Truck },
      { href: "/sales", label: "Penjualan & Saluran", icon: Receipt },
    ],
  },
  {
    title: "Keuangan & Akuntansi",
    items: [
      { href: "/expenses", label: "Pengeluaran Biaya", icon: Wallet },
      { href: "/cash-bank", label: "Kas & Bank", icon: Landmark },
      { href: "/accounting", label: "Sistem Akuntansi", icon: BookOpenCheck },
      { href: "/reports", label: "Laporan Keuangan", icon: FileBarChart2 },
      { href: "/assets", label: "Aset Tetap", icon: Building2 },
    ],
  },
  {
    title: "Konfigurasi",
    items: [{ href: "/settings", label: "Pengaturan & Backup", icon: Settings }],
  },
];

const MOBILE_BOTTOM_TABS = [
  { href: "/dashboard", label: "Beranda", icon: LayoutDashboard },
  { href: "/pos", label: "Kasir POS", icon: ShoppingCart },
  { href: "/inventory", label: "Stok", icon: Package },
  { href: "/reports", label: "Laporan", icon: FileBarChart2 },
];

export function AppShell({
  children,
  userName,
  businessName,
  timezone = "Asia/Makassar",
}: {
  children: React.ReactNode;
  userName: string;
  businessName: string;
  timezone?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme, canInstallPwa, triggerInstallPwa } = useAppPreferences();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [clockText, setClockText] = useState<string>("");

  useEffect(() => {
    const update = () => setClockText(formatDateTimeID(new Date(), timezone));
    update();
    const timer = setInterval(update, 30000);
    return () => clearInterval(timer);
  }, [timezone]);

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.replace("/login");
      router.refresh();
    }
  };

  return (
    <div className="min-h-screen flex bg-[var(--background)] text-[var(--foreground)]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#0F2942] text-slate-100 border-r border-slate-800 z-30">
        <div className="flex items-center gap-3 px-5 h-16 border-b border-white/10">
          <img
            src="/icons/icon-192.png"
            alt="Logo CulinaLedger"
            className="h-9 w-9 rounded-lg object-cover border border-white/15"
          />
          <div className="min-w-0">
            <p className="text-sm font-bold tracking-tight text-white truncate">CulinaLedger</p>
            <p className="text-[11px] text-emerald-400 truncate">{businessName}</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {NAV_GROUPS.map((group) => (
            <div key={group.title}>
              <p className="px-2.5 mb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                {group.title}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active =
                    pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors",
                        active
                          ? "bg-emerald-600 text-white shadow-xs"
                          : "text-slate-300 hover:bg-white/10 hover:text-white"
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-white/10 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-white truncate">{userName}</p>
              <p className="text-[11px] text-slate-400">Pemilik Usaha</p>
            </div>
            <button
              id="btn-sidebar-logout"
              onClick={handleLogout}
              title="Keluar dari akun"
              className="rounded-lg p-2 text-slate-300 hover:bg-red-500/20 hover:text-red-300 transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:pl-64 min-w-0 pb-16 lg:pb-0">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b bg-[var(--surface)]/95 px-4 lg:px-6 backdrop-blur-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              aria-label="Buka menu navigasi"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden rounded-lg p-1.5 hover:bg-[var(--surface-muted)] cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="font-semibold text-sm truncate">{businessName}</span>
          </div>

          <div className="flex items-center gap-2">
            {clockText && (
              <div className="hidden sm:flex items-center gap-1.5 rounded-lg bg-[var(--surface-muted)] px-2.5 py-1 text-xs font-mono text-[var(--muted-text)]">
                <Clock className="h-3.5 w-3.5 text-emerald-600" />
                <span>{clockText}</span>
              </div>
            )}

            {canInstallPwa && (
              <button
                type="button"
                onClick={triggerInstallPwa}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 px-2.5 py-1 text-xs font-medium hover:bg-amber-500/25 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Pasang Aplikasi</span>
              </button>
            )}

            <button
              id="btn-theme-toggle"
              type="button"
              onClick={toggleTheme}
              title={theme === "light" ? "Aktifkan Mode Gelap" : "Aktifkan Mode Terang"}
              className="rounded-lg border p-2 hover:bg-[var(--surface-muted)] transition-colors cursor-pointer"
            >
              {theme === "light" ? (
                <Moon className="h-4 w-4 text-slate-700" />
              ) : (
                <Sun className="h-4 w-4 text-amber-400" />
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      {/* Smartphone Fixed Bottom Navigation */}
      <nav className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 flex items-center justify-around border-t bg-[var(--surface)] h-15 px-1 shadow-lg">
        {MOBILE_BOTTOM_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={cn(
                "flex flex-col items-center justify-center gap-0.5 py-1 px-2 text-[11px] font-medium rounded-lg",
                active
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-[var(--muted-text)]"
              )}
            >
              <Icon className="h-5 w-5" />
              <span>{tab.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 py-1 px-2 text-[11px] font-medium text-[var(--muted-text)] cursor-pointer"
        >
          <Menu className="h-5 w-5" />
          <span>Semua Modul</span>
        </button>
      </nav>

      {/* Mobile Slide-Over Full Navigation Drawer */}
      {drawerOpen && (
        <div className="no-print lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative flex w-72 max-w-[85vw] flex-col bg-[#0F2942] text-white z-10 h-full">
            <div className="flex items-center justify-between px-4 h-14 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <img src="/icons/icon-192.png" alt="Logo" className="h-7 w-7 rounded-md" />
                <span className="font-bold text-sm">CulinaLedger</span>
              </div>
              <button onClick={() => setDrawerOpen(false)} className="p-1 text-slate-300">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-4">
              {NAV_GROUPS.map((group) => (
                <div key={group.title}>
                  <p className="px-2 mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    {group.title}
                  </p>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = pathname === item.href;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setDrawerOpen(false)}
                        className={cn(
                          "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium",
                          active ? "bg-emerald-600 text-white" : "text-slate-200 hover:bg-white/10"
                        )}
                      >
                        <Icon className="h-4 w-4" />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              ))}
            </div>
            <div className="border-t border-white/10 p-3 flex items-center justify-between">
              <span className="text-xs truncate">{userName}</span>
              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 text-xs text-red-300 px-2.5 py-1.5 rounded-md bg-red-500/15"
              >
                <LogOut className="h-3.5 w-3.5" />
                Keluar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
