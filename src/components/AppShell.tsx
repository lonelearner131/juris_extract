"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Building2,
  CheckSquare,
  ChevronRight,
  FileUp,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { GovEmblem } from "@/components/GovEmblem";
import type { SessionUser } from "@/lib/types";

interface AppShellProps {
  breadcrumb: string;
  rightSlot?: React.ReactNode;
  initialUser?: SessionUser | null;
  children: React.ReactNode;
}

export function AppShell({
  breadcrumb,
  rightSlot,
  initialUser,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(initialUser ?? null);
  const [pendingCount, setPendingCount] = useState<number | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [fontScale, setFontScale] = useState<"sm" | "md" | "lg">("md");
  const [highContrast, setHighContrast] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/session", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const sessionUser: SessionUser | null = data.user ?? null;
        setUser(sessionUser);
        if (sessionUser?.role === "nodal") {
          fetch("/api/cases?status=pending_review", { cache: "no-store" })
            .then((r) => (r.ok ? r.json() : null))
            .then((casesData) => {
              if (active && casesData && Array.isArray(casesData.cases)) {
                setPendingCount(casesData.cases.length);
              }
            })
            .catch(() => {});
        } else {
          setPendingCount(null);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [pathname]);

  useEffect(() => {
    const html = document.documentElement;
    html.classList.remove("gov-font-sm", "gov-font-md", "gov-font-lg");
    html.classList.add(`gov-font-${fontScale}`);
  }, [fontScale]);

  useEffect(() => {
    const html = document.documentElement;
    if (highContrast) {
      html.classList.add("gov-high-contrast");
    } else {
      html.classList.remove("gov-high-contrast");
    }
  }, [highContrast]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.push("/");
    router.refresh();
  };

  const navItems =
    user?.role === "nodal"
      ? [
          { href: "/nodal", label: "Nodal Officer Dashboard", icon: LayoutDashboard },
          {
            href: "/review",
            label: "Scrutiny & Verification Queue",
            icon: CheckSquare,
            badge: pendingCount,
          },
          { href: "/upload", label: "Upload Court Order", icon: FileUp },
        ]
      : user?.role === "department"
        ? [
            {
              href: "/department",
              label: `${user.departmentName || "Department"} Dashboard`,
              icon: Building2,
            },
          ]
        : [{ href: "/", label: "Portal Home & Officer Sign-In", icon: Home }];

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <div className="flex min-h-screen flex-col bg-[#F4F6F9] text-[#0F172A]">
      {/* Karnataka State Top Ribbon */}
      <div className="gov-kar-ribbon w-full" />

      {/* GIGW Accessibility & Government Identity Utility Strip */}
      <div className="bg-[#072A66] text-white">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-1.5 text-[11px] lg:px-6">
          <div className="flex items-center gap-2 font-medium">
            <span className="font-semibold text-[#FDE047]">ಕರ್ನಾಟಕ ಸರ್ಕಾರ</span>
            <span className="text-white/50">|</span>
            <span className="tracking-wide">GOVERNMENT OF KARNATAKA</span>
            <span className="hidden text-white/50 sm:inline">·</span>
            <span className="hidden text-white/85 sm:inline">
              Judicial Compliance Monitoring Cell
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <a
              href="#main-content"
              className="hidden text-white/90 underline-offset-2 hover:underline sm:inline"
            >
              Skip to Main Content
            </a>
            <span className="hidden text-white/30 sm:inline">|</span>
            <div className="flex items-center gap-1" aria-label="Text size controls">
              <button
                type="button"
                onClick={() => setFontScale("sm")}
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  fontScale === "sm" ? "bg-white text-[#072A66]" : "bg-white/10 text-white hover:bg-white/20"
                }`}
                title="Decrease font size"
              >
                A-
              </button>
              <button
                type="button"
                onClick={() => setFontScale("md")}
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  fontScale === "md" ? "bg-white text-[#072A66]" : "bg-white/10 text-white hover:bg-white/20"
                }`}
                title="Reset font size"
              >
                A
              </button>
              <button
                type="button"
                onClick={() => setFontScale("lg")}
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  fontScale === "lg" ? "bg-white text-[#072A66]" : "bg-white/10 text-white hover:bg-white/20"
                }`}
                title="Increase font size"
              >
                A+
              </button>
            </div>
            <button
              type="button"
              onClick={() => setHighContrast((c) => !c)}
              className={`rounded border px-2 py-0.5 text-[10px] font-medium ${
                highContrast
                  ? "border-[#FDE047] bg-[#FDE047] text-[#072A66]"
                  : "border-white/30 text-white hover:bg-white/10"
              }`}
            >
              {highContrast ? "Standard View" : "High Contrast"}
            </button>
          </div>
        </div>
      </div>

      {/* Official Government Masthead */}
      <header className="border-b border-[#D0D7DE] bg-white">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 py-3.5 lg:px-6">
          <Link href={user ? (user.role === "nodal" ? "/nodal" : "/department") : "/"} className="flex items-center gap-3.5">
            <GovEmblem className="h-12 w-12 shrink-0" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-lg font-bold tracking-tight text-[#0B3D91] sm:text-xl">
                  JurisExtract Karnataka
                </span>
                <span className="rounded border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#0B3D91]">
                  Official Compliance Portal
                </span>
              </div>
              <p className="text-xs text-[#334155]">
                Department of Law, Justice &amp; Human Rights · Government of Karnataka
              </p>
            </div>
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            {rightSlot}
            {user ? (
              <div className="flex items-center gap-2.5 rounded border border-[#D0D7DE] bg-[#F8FAFC] px-3 py-1.5">
                <div className="flex items-center gap-2">
                  {user.role === "nodal" ? (
                    <ShieldCheck className="h-4 w-4 text-[#0B3D91]" strokeWidth={1.75} />
                  ) : (
                    <UserCheck className="h-4 w-4 text-[#15803D]" strokeWidth={1.75} />
                  )}
                  <div className="text-left">
                    <p className="text-xs font-semibold text-[#0F172A]">
                      {user.displayName}
                    </p>
                    <p className="text-[10px] text-[#475569]">
                      {user.role === "nodal"
                        ? "State Nodal Officer"
                        : `${user.departmentName} (${user.departmentShortCode})`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#B91C1C] hover:border-[#FECACA] hover:bg-[#FEF2F2]"
                >
                  <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Sign Out
                </button>
              </div>
            ) : (
              <div className="hidden items-center gap-2 rounded border border-[#D0D7DE] bg-[#F8FAFC] px-3 py-1.5 text-xs text-[#334155] sm:flex">
                <ShieldCheck className="h-4 w-4 text-[#0B3D91]" strokeWidth={1.75} />
                <span>Vidhana Soudha · e-Governance Cell</span>
              </div>
            )}
          </div>
        </div>

        {/* Primary Government Navy Navigation Bar */}
        <div className="bg-[#0B3D91] text-white">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between px-4 lg:px-6">
            <nav className="hidden items-center gap-1 sm:flex" aria-label="Primary navigation">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`inline-flex items-center gap-2 border-b-[3px] px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                      active
                        ? "border-[#EAB308] bg-[#072A66] text-white"
                        : "border-transparent text-white/90 hover:bg-[#083075] hover:text-white"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>{item.label}</span>
                    {"badge" in item &&
                      item.badge !== null &&
                      item.badge !== undefined &&
                      item.badge > 0 && (
                        <span className="rounded-full bg-[#EAB308] px-1.5 py-0.2 font-mono text-[10px] font-bold text-[#072A66]">
                          {item.badge}
                        </span>
                      )}
                  </Link>
                );
              })}
            </nav>

            <div className="flex w-full items-center justify-between py-2 sm:hidden">
              <span className="text-xs font-semibold">Navigation Menu</span>
              <button
                type="button"
                onClick={() => setMobileOpen((o) => !o)}
                aria-label="Toggle navigation menu"
                className="rounded border border-white/25 p-1 text-white"
              >
                {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {mobileOpen && (
            <nav className="border-t border-white/15 bg-[#072A66] px-4 py-2 sm:hidden">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center justify-between rounded px-3 py-2 text-xs font-semibold ${
                      active ? "bg-[#0B3D91] text-[#FDE047]" : "text-white/90"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Icon className="h-3.5 w-3.5" />
                      {item.label}
                    </span>
                    {"badge" in item &&
                      item.badge !== null &&
                      item.badge !== undefined &&
                      item.badge > 0 && (
                        <span className="rounded-full bg-[#EAB308] px-1.5 py-0.5 text-[10px] font-bold text-[#072A66]">
                          {item.badge}
                        </span>
                      )}
                  </Link>
                );
              })}
            </nav>
          )}
        </div>

        {/* Breadcrumb Sub-bar */}
        <div className="border-t border-[#E2E8F0] bg-[#F8FAFC]">
          <div className="mx-auto flex max-w-[1440px] items-center gap-1.5 px-4 py-1.5 text-[11px] text-[#475569] lg:px-6">
            <span className="font-semibold text-[#0B3D91]">Government of Karnataka</span>
            <ChevronRight className="h-3 w-3 text-[#94A3B8]" />
            <span className="truncate font-medium text-[#0F172A]">{breadcrumb}</span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="main-content" className="flex-1">
        {children}
      </main>

      {/* Official Government of Karnataka GIGW Footer */}
      <footer className="mt-auto border-t-4 border-[#EAB308] bg-[#072A66] text-white">
        <div className="mx-auto max-w-[1440px] px-4 py-6 lg:px-6">
          <div className="flex flex-col justify-between gap-4 border-b border-white/15 pb-4 md:flex-row md:items-center">
            <div className="space-y-1 text-xs">
              <p className="font-semibold text-[#FDE047]">
                ಕರ್ನಾಟಕ ಸರ್ಕಾರ | Government of Karnataka
              </p>
              <p className="text-white/85">
                Content Owned &amp; Maintained by Judicial Compliance Monitoring Cell,
                Department of Law, Justice &amp; Human Rights, Vidhana Soudha, Bengaluru - 560001.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-white/80">
              <span>Website Policies</span>
              <span>·</span>
              <span>Accessibility Statement</span>
              <span>·</span>
              <span>Helpdesk: 080-2225-8400</span>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/70">
            <span>
              Designed &amp; Developed in accordance with Guidelines for Indian Government Websites (GIGW).
            </span>
            <span>Official Compliance Monitoring System — Karnataka State</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
