"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileCheck2,
  KeyRound,
  Landmark,
  Loader2,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GovEmblem } from "@/components/GovEmblem";
import { DEPARTMENTS, NODAL_ACCOUNTS } from "@/lib/departments";
import type { SessionUser } from "@/lib/types";

export default function KarnatakaPortalHomePage() {
  const router = useRouter();
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);
  const [loginType, setLoginType] = useState<"nodal" | "department">("nodal");
  const [selectedDeptId, setSelectedDeptId] = useState<string>(DEPARTMENTS[0]?.id ?? "home");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDemoCreds, setShowDemoCreds] = useState(true);

  useEffect(() => {
    fetch("/api/auth/session", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.user) {
          setSessionUser(data.user);
        }
      })
      .catch(() => {});
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          loginType,
          username,
          password,
          departmentId: loginType === "department" ? selectedDeptId : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.status === "error") {
        throw new Error(data.error || "Sign-in failed.");
      }
      router.push(data.redirectTo || (loginType === "nodal" ? "/nodal" : "/department"));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in.");
      setSubmitting(false);
    }
  };

  const fillNodalDemo = () => {
    const acct = NODAL_ACCOUNTS[0];
    if (!acct) return;
    setLoginType("nodal");
    setUsername(acct.username);
    setPassword(acct.password);
    setError(null);
  };

  const fillDepartmentDemo = (deptId: string) => {
    const dept = DEPARTMENTS.find((d) => d.id === deptId);
    if (!dept) return;
    setLoginType("department");
    setSelectedDeptId(dept.id);
    setUsername(dept.username);
    setPassword(dept.password);
    setError(null);
  };

  return (
    <AppShell
      breadcrumb="Portal Home & Officer Sign-In"
      initialUser={sessionUser}
    >
      {/* Hero Banner */}
      <section className="border-b border-[#D0D7DE] bg-white">
        <div className="mx-auto max-w-[1440px] px-4 py-8 lg:px-6 lg:py-10">
          {sessionUser && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 text-xs text-[#065F46]">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#15803D]" strokeWidth={1.75} />
                <span>
                  Signed in as <strong>{sessionUser.displayName}</strong> (
                  {sessionUser.role === "nodal"
                    ? "State Nodal Officer"
                    : sessionUser.departmentName}
                  )
                </span>
              </div>
              <Link
                href={sessionUser.role === "nodal" ? "/nodal" : "/department"}
                className="inline-flex items-center gap-1.5 rounded bg-[#15803D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#166534]"
              >
                Open My Dashboard
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}

          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            {/* Left Column: Karnataka Portal Mandate & Guidelines */}
            <div className="space-y-6 lg:col-span-7">
              <div>
                <div className="inline-flex items-center gap-2 rounded border border-[#FDE68A] bg-[#FFFBEB] px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#B45309]">
                  <Landmark className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Government of Karnataka · Judicial Compliance Cell
                </div>
                <h1 className="mt-3 text-2xl font-bold tracking-tight text-[#0B3D91] sm:text-3xl">
                  Centralized Court Directive Monitoring &amp; Departmental Compliance Portal
                </h1>
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#334155]">
                  Official portal for the State Nodal Officer and Secretariat Departments of the
                  Government of Karnataka to scrutinize orders of the Hon&apos;ble High Court of
                  Karnataka and Supreme Court of India, assign statutory timelines, and record
                  departmental compliance status with verified order extracts.
                </p>
              </div>

              {/* 3 Official Administrative Pillars (No tech/architecture jargon) */}
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                <div className="gov-card p-4">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#0B3D91]">
                    <FileCheck2 className="h-4 w-4 text-[#D97706]" strokeWidth={1.75} />
                    1. Nodal Scrutiny
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
                    Court orders are digitized and verified line-by-line by the State Nodal Officer
                    against certified PDF records before publication.
                  </p>
                </div>

                <div className="gov-card p-4">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#0B3D91]">
                    <Building2 className="h-4 w-4 text-[#0B3D91]" strokeWidth={1.75} />
                    2. Department Routing
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
                    Verified directives are routed directly to the concerned Karnataka State
                    Department with statutory deadlines and exact order quotes.
                  </p>
                </div>

                <div className="gov-card p-4">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#0B3D91]">
                    <ShieldCheck className="h-4 w-4 text-[#15803D]" strokeWidth={1.75} />
                    3. Action Tracking
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
                    Department Officers update execution progress and Government Order references,
                    providing real-time compliance visibility to Vidhana Soudha.
                  </p>
                </div>
              </div>

              {/* Official Noticeboard */}
              <div className="rounded-md border border-[#D0D7DE] bg-[#F8FAFC] p-4">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[#0B3D91]">
                  Standing Instructions &amp; Portal Notices
                </h2>
                <ul className="mt-2.5 space-y-2 text-xs text-[#334155]">
                  <li className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#B91C1C]" />
                    <span>
                      <strong>Zero Unverified Publication:</strong> No court directive is dispatched
                      to department dashboards until approved by the State Nodal Officer.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0B3D91]" />
                    <span>
                      <strong>Imminent Deadlines (≤ 30 Days):</strong> Directives marked immediate
                      or due within 30 days require priority departmental action updates.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#15803D]" />
                    <span>
                      <strong>Kannada &amp; Multilingual Support:</strong> Verified directives can be
                      viewed in Kannada (ಕನ್ನಡ) and all Scheduled Indian Languages for district-level
                      circulation.
                    </span>
                  </li>
                </ul>
              </div>
            </div>

            {/* Right Column: Official Role-Based Sign-In Card */}
            <div className="lg:col-span-5">
              <div className="overflow-hidden rounded-md border border-[#D0D7DE] bg-white shadow-sm">
                <div className="gov-kar-ribbon" />
                <div className="border-b border-[#D0D7DE] bg-[#F8FAFC] px-5 py-3.5">
                  <div className="flex items-center gap-2.5">
                    <GovEmblem className="h-8 w-8" />
                    <div>
                      <h2 className="text-sm font-bold text-[#0B3D91]">
                        Authorized Officer Sign-In
                      </h2>
                      <p className="text-[11px] text-[#475569]">
                        Karnataka Judicial Compliance Monitoring System
                      </p>
                    </div>
                  </div>
                </div>

                {/* Role Tabs */}
                <div className="grid grid-cols-2 border-b border-[#D0D7DE] bg-[#F4F6F9]">
                  <button
                    type="button"
                    onClick={() => {
                      setLoginType("nodal");
                      setError(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 text-xs font-semibold transition-colors ${
                      loginType === "nodal"
                        ? "border-[#0B3D91] bg-white text-[#0B3D91]"
                        : "border-transparent text-[#475569] hover:text-[#0F172A]"
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                    State Nodal Officer
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLoginType("department");
                      setError(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 text-xs font-semibold transition-colors ${
                      loginType === "department"
                        ? "border-[#0B3D91] bg-white text-[#0B3D91]"
                        : "border-transparent text-[#475569] hover:text-[#0F172A]"
                    }`}
                  >
                    <Building2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Department Officer
                  </button>
                </div>

                <form onSubmit={handleLogin} className="space-y-3.5 p-5">
                  {loginType === "department" && (
                    <div>
                      <label
                        htmlFor="dept-select"
                        className="block text-xs font-semibold text-[#334155]"
                      >
                        Karnataka State Department
                      </label>
                      <select
                        id="dept-select"
                        value={selectedDeptId}
                        onChange={(e) => setSelectedDeptId(e.target.value)}
                        className="mt-1 w-full rounded border border-[#D0D7DE] bg-white px-3 py-2 text-xs text-[#0F172A] outline-none focus:border-[#0B3D91]"
                      >
                        {DEPARTMENTS.map((dept) => (
                          <option key={dept.id} value={dept.id}>
                            {dept.name} ({dept.shortCode})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="login-username"
                      className="block text-xs font-semibold text-[#334155]"
                    >
                      Official Gov.in User ID
                    </label>
                    <input
                      id="login-username"
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder={
                        loginType === "nodal"
                          ? "nodal.officer@karnataka.gov.in"
                          : "dept.revenue@karnataka.gov.in"
                      }
                      className="mt-1 w-full rounded border border-[#D0D7DE] px-3 py-2 text-xs text-[#0F172A] outline-none focus:border-[#0B3D91]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-semibold text-[#334155]"
                    >
                      Password
                    </label>
                    <input
                      id="login-password"
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter official password"
                      className="mt-1 w-full rounded border border-[#D0D7DE] px-3 py-2 text-xs text-[#0F172A] outline-none focus:border-[#0B3D91]"
                    />
                  </div>

                  {error && (
                    <div className="flex items-start gap-2 rounded border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-xs text-[#B91C1C]">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                      <span>{error}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex w-full items-center justify-center gap-2 rounded bg-[#0B3D91] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#072A66] disabled:opacity-60"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Verifying Credentials...
                      </>
                    ) : (
                      <>
                        <Lock className="h-3.5 w-3.5" strokeWidth={1.75} />
                        {loginType === "nodal"
                          ? "Sign In as State Nodal Officer"
                          : "Sign In to Department Dashboard"}
                      </>
                    )}
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Demo Credentials Directory for Evaluation */}
      <section className="mx-auto max-w-[1440px] px-4 py-6 lg:px-6">
        <div className="overflow-hidden rounded-md border border-[#D0D7DE] bg-white">
          <button
            type="button"
            onClick={() => setShowDemoCreds((s) => !s)}
            className="flex w-full items-center justify-between bg-[#F8FAFC] px-5 py-3 text-left"
          >
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#0B3D91]" strokeWidth={1.75} />
              <span className="text-xs font-bold uppercase tracking-wider text-[#0B3D91]">
                Demo Login Credentials Directory (State Nodal Officer &amp; {DEPARTMENTS.length} Karnataka Departments)
              </span>
            </div>
            {showDemoCreds ? (
              <ChevronUp className="h-4 w-4 text-[#475569]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#475569]" />
            )}
          </button>

          {showDemoCreds && (
            <div className="space-y-5 border-t border-[#D0D7DE] p-5">
              {/* State Nodal Officer Card */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] p-4">
                <div>
                  <span className="inline-block rounded bg-[#0B3D91] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                    State Nodal Officer
                  </span>
                  <p className="mt-1.5 text-sm font-bold text-[#0F172A]">
                    {NODAL_ACCOUNTS[0].officerName} — {NODAL_ACCOUNTS[0].designation}
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-[#334155]">
                    User ID: <strong>{NODAL_ACCOUNTS[0].username}</strong> · Password:{" "}
                    <strong>{NODAL_ACCOUNTS[0].password}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={fillNodalDemo}
                  className="rounded border border-[#0B3D91] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0B3D91] hover:bg-[#0B3D91] hover:text-white"
                >
                  Fill Nodal Credentials
                </button>
              </div>

              {/* 10 Karnataka Departments Grid */}
              <div>
                <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#475569]">
                  Karnataka State Department Officer Accounts ({DEPARTMENTS.length} Major Departments)
                </h3>
                <div className="overflow-x-auto rounded border border-[#D0D7DE]">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-[#D0D7DE] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
                      <tr>
                        <th className="px-3.5 py-2.5">Code</th>
                        <th className="px-3.5 py-2.5">Karnataka Department</th>
                        <th className="px-3.5 py-2.5">Designated Officer</th>
                        <th className="px-3.5 py-2.5">Demo User ID</th>
                        <th className="px-3.5 py-2.5">Password</th>
                        <th className="px-3.5 py-2.5 text-right">Quick Fill</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {DEPARTMENTS.map((dept) => (
                        <tr key={dept.id} className="hover:bg-[#F8FAFC]">
                          <td className="px-3.5 py-2.5 font-mono text-[11px] font-bold text-[#0B3D91]">
                            {dept.shortCode}
                          </td>
                          <td className="px-3.5 py-2.5 font-semibold text-[#0F172A]">
                            {dept.name}
                          </td>
                          <td className="px-3.5 py-2.5 text-[#334155]">{dept.officerName}</td>
                          <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#0F172A]">
                            {dept.username}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#475569]">
                            {dept.password}
                          </td>
                          <td className="px-3.5 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => fillDepartmentDemo(dept.id)}
                              className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0B3D91] hover:border-[#0B3D91] hover:bg-[#EFF6FF]"
                            >
                              Use Account
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </AppShell>
  );
}
