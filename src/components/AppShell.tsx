"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  CheckSquare,
  FileUp,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Scale,
  X,
} from "lucide-react";

interface HealthInfo {
  status: string;
  mode: string;
  languagesSupported?: number;
}

interface AppShellProps {
  breadcrumb: string;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({ breadcrumb, rightSlot, children }: AppShellProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState<number | null>(null);
  const [health, setHealth] = useState<HealthInfo | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/health")
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setHealth(data);
        if (data?.status === "online") {
          fetch("/api/cases?status=pending_review")
            .then((r) => (r.ok ? r.json() : null))
            .then((casesData) => {
              if (active && casesData && Array.isArray(casesData.cases)) {
                setPendingCount(casesData.cases.length);
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {
        if (active) setHealth({ status: "degraded", mode: "serverless" });
      });

    return () => {
      active = false;
    };
  }, [pathname]);

  const navItems = [
    { href: "/", label: "Architecture", icon: Scale },
    { href: "/dashboard", label: "Executive Dashboard", icon: LayoutDashboard },
    { href: "/upload", label: "Upload Judgment", icon: FileUp },
    {
      href: "/review",
      label: "HITL Review Queue",
      icon: CheckSquare,
      badge: pendingCount,
    },
  ];

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  const railContent = (
    <div className="flex h-full flex-col justify-between bg-white">
      <div>
        <div className="flex h-14 items-center justify-between border-b border-[#E2E8F0] px-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-6 w-6 items-center justify-center rounded bg-[#F38020] font-mono text-xs font-bold text-white">
              JE
            </span>
            {!collapsed && (
              <div className="flex items-baseline gap-1.5">
                <span className="text-sm font-semibold tracking-tight text-[#0F172A]">
                  JurisExtract
                </span>
                <span className="font-mono text-[10px] text-[#64748B]">v2.0</span>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden rounded p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A] lg:inline-flex"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} />
            ) : (
              <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} />
            )}
          </button>
        </div>

        <nav className="space-y-1 p-2.5" aria-label="Primary navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center justify-between rounded px-2.5 py-2 text-[13px] font-medium transition-colors ${
                  active
                    ? "border border-[#FDBA74] bg-[#FFF7ED] text-[#0F172A]"
                    : "border border-transparent text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? "text-[#F38020]" : "text-[#64748B]"
                    }`}
                    strokeWidth={1.75}
                  />
                  {!collapsed && <span>{item.label}</span>}
                </span>
                {!collapsed && item.badge !== null && item.badge !== undefined && item.badge > 0 && (
                  <span className="rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-[#D97706]">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      {!collapsed && (
        <div className="border-t border-[#E2E8F0] p-3">
          <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[#475569]">
                Pipeline Runtime
              </span>
              <span
                className={`inline-flex items-center gap-1 font-mono text-[10px] font-medium ${
                  health?.status === "online" ? "text-[#059669]" : "text-[#D97706]"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    health?.status === "online" ? "bg-[#059669]" : "bg-[#D97706]"
                  }`}
                />
                {health ? health.status.toUpperCase() : "CHECKING"}
              </span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-[#64748B]">
              Mode: {health?.mode === "proxy" ? "FastAPI + ChromaDB" : "Vercel Serverless"}
            </p>
            <p className="mt-0.5 font-mono text-[10px] text-[#64748B]">
              22 Scheduled Languages + EN
            </p>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      {/* Desktop rail */}
      <aside
        className={`hidden shrink-0 border-r border-[#E2E8F0] bg-white transition-all lg:block ${
          collapsed ? "w-16" : "w-60"
        }`}
      >
        <div className="sticky top-0 h-screen">{railContent}</div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#0F172A]/25"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 border-r border-[#E2E8F0] bg-white">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-3.5 rounded p-1 text-[#64748B] hover:bg-[#F1F5F9]"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
            {railContent}
          </aside>
        </div>
      )}

      {/* Main workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white px-4 lg:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="rounded border border-[#E2E8F0] p-1.5 text-[#475569] hover:bg-[#F8FAFC] lg:hidden"
            >
              <Menu className="h-4 w-4" strokeWidth={1.75} />
            </button>
            <div className="flex items-center gap-2 truncate text-xs text-[#64748B]">
              <span className="font-mono text-[#0F172A]">JurisExtract</span>
              <span>/</span>
              <span className="truncate font-medium text-[#475569]">{breadcrumb}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {rightSlot}
            <div className="hidden items-center gap-1.5 rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 font-mono text-[11px] text-[#475569] sm:inline-flex">
              <Activity className="h-3.5 w-3.5 text-[#059669]" strokeWidth={1.75} />
              <span>0% Unverified Leakage</span>
            </div>
          </div>
        </header>

        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}
