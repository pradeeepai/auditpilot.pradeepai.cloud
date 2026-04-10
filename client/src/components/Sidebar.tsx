import { useState, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { LayoutDashboard, ScanLine, ClipboardList, ShieldAlert, Menu, X, ChevronRight, LogOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import type { Scan } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import ThemeSwitcher from "./ThemeSwitcher";

const navItems = [
  { href: "/", icon: LayoutDashboard, label: "Dashboard" },
  { href: "/scan", icon: ScanLine, label: "New Scan" },
  { href: "/basic-checks", icon: ShieldAlert, label: "Basic Checks" },
  { href: "/checklist", icon: ClipboardList, label: "Checklist" },
];

function SidebarContent({ onNavigate, onLogout }: { onNavigate?: () => void; onLogout?: () => void }) {
  const [location] = useLocation();

  const { data: scans } = useQuery<Scan[]>({
    queryKey: ["/api/scans"],
    queryFn: () => apiRequest("/api/scans"),
    refetchInterval: 5000,
  });

  const recentScans = (scans ?? []).slice(0, 5);

  return (
    <>
      {/* Logo */}
      <div className="px-4 py-5 border-b" style={{ borderColor: "var(--color-border-subtle)" }}>
        <Link href="/" className="flex items-center gap-2.5 group" onClick={onNavigate}>
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
            style={{
              background: "var(--color-accent-dim)",
              border: "1px solid color-mix(in srgb, var(--color-accent) 25%, transparent)",
            }}
          >
            <svg aria-label="AuditPilot" viewBox="0 0 24 24" width="18" height="18" fill="none">
              <path d="M12 2L4 6v6c0 5.25 3.4 10.15 8 11.35C16.6 22.15 20 17.25 20 12V6L12 2z" stroke="var(--color-accent)" strokeWidth="1.5" strokeLinejoin="round"/>
              <path d="M9 12l2 2 4-4" stroke="var(--color-accent)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </div>
          <div>
            <div className="font-display text-base" style={{ color: "var(--color-text-primary)" }}>AuditPilot</div>
            <div className="mono text-[10px]" style={{ color: "var(--color-text-muted)" }}>Navigating Compliance</div>
          </div>
        </Link>
      </div>

      {/* Navigation */}
      <nav className="px-3 py-4 flex flex-col gap-0.5">
        {navItems.map(({ href, icon: Icon, label }) => {
          const active = location === href;
          return (
            <Link
              key={href}
              href={href}
              className={cn("flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-all duration-160")}
              style={{
                color: active ? "var(--color-accent)" : "var(--color-text-secondary)",
                background: active ? "var(--color-bg-active)" : "transparent",
                fontWeight: active ? 500 : 400,
              }}
              onClick={onNavigate}
              data-testid={`nav-${label.toLowerCase().replace(" ", "-")}`}
            >
              <Icon size={15} />
              {label}
            </Link>
          );
        })}
      </nav>

      {/* Recent Scans */}
      {recentScans.length > 0 && (
        <div className="px-3 mt-1">
          <div className="eyebrow px-1 mb-2">Recent Scans</div>
          <div className="flex flex-col gap-0.5">
            {recentScans.map(scan => {
              const active = location === `/scans/${scan.id}`;
              return (
                <Link
                  key={scan.id}
                  href={`/scans/${scan.id}`}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-all duration-160"
                  style={{
                    color: active ? "var(--color-accent)" : "var(--color-text-muted)",
                    background: active ? "var(--color-bg-active)" : "transparent",
                  }}
                  onClick={onNavigate}
                  data-testid={`scan-link-${scan.id}`}
                >
                  <div
                    className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                    style={{
                      background:
                        scan.status === "completed" ? "var(--color-status-green)" :
                        scan.status === "failed" ? "var(--color-status-red)" : "var(--color-status-yellow)",
                    }}
                  />
                  <span className="truncate mono">{scan.account_id.replace("pending", "...")}</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="mt-auto px-3 py-3 border-t flex items-center justify-between" style={{ borderColor: "var(--color-border-subtle)" }}>
        <ThemeSwitcher />
        {onLogout && (
          <button
            onClick={onLogout}
            className="flex items-center gap-1 text-[10px] px-2 py-1.5 rounded-md transition-colors"
            style={{ color: "var(--color-text-muted)" }}
            data-testid="btn-logout"
          >
            <LogOut size={11} />
            <span className="mono">Logout</span>
          </button>
        )}
      </div>
    </>
  );
}

export default function Sidebar({ onLogout }: { onLogout?: () => void } = {}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [location] = useLocation();

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [location]);

  return (
    <>
      {/* Mobile hamburger button */}
      <button
        onClick={() => setMobileOpen(true)}
        className="fixed top-3 left-3 z-50 md:hidden flex items-center justify-center w-10 h-10 rounded-xl border"
        style={{
          background: "var(--color-bg-card)",
          borderColor: "var(--color-border-subtle)",
          color: "var(--color-text-primary)",
          boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
        }}
        data-testid="btn-mobile-menu"
      >
        <Menu size={18} />
      </button>

      {/* Mobile drawer overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden"
          style={{ background: "rgba(0,0,0,0.4)" }}
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Mobile drawer */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 w-64 flex flex-col border-r transform transition-transform duration-200 ease-out md:hidden",
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        )}
        style={{
          background: "var(--color-bg-sidebar)",
          borderColor: "var(--color-border-subtle)",
        }}
      >
        <button
          onClick={() => setMobileOpen(false)}
          className="absolute top-4 right-4"
          style={{ color: "var(--color-text-muted)" }}
          data-testid="btn-close-menu"
        >
          <X size={18} />
        </button>
        <SidebarContent onNavigate={() => setMobileOpen(false)} onLogout={onLogout} />
      </aside>

      {/* Desktop sidebar */}
      <aside
        className="hidden md:flex w-56 flex-shrink-0 flex-col border-r"
        style={{
          background: "var(--color-bg-sidebar)",
          borderColor: "var(--color-border-subtle)",
        }}
        data-testid="sidebar"
      >
        <SidebarContent onLogout={onLogout} />
      </aside>
    </>
  );
}
