import { useState } from "react";
import { Shield, Eye, EyeOff, LogIn } from "lucide-react";

interface LoginProps {
  onLogin: (token: string, email: string) => void;
}

const API_BASE = "__PORT_5000__".startsWith("__") ? "" : "__PORT_5000__";

export default function Login({ onLogin }: LoginProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch(`${API_BASE}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Login failed");
        return;
      }

      onLogin(data.token, data.email);
    } catch (err: any) {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center p-6"
      style={{ background: "var(--color-bg-sidebar)" }}
    >
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="flex flex-col items-center mb-8">
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center mb-4"
            style={{
              background: "var(--color-accent-dim)",
              border: "1px solid color-mix(in srgb, var(--color-accent) 25%, transparent)",
            }}
          >
            <svg aria-label="AuditPilot" viewBox="0 0 24 24" width="28" height="28" fill="none">
              <path
                d="M12 2L4 6v6c0 5.25 3.4 10.15 8 11.35C16.6 22.15 20 17.25 20 12V6L12 2z"
                stroke="var(--color-accent)" strokeWidth="1.5" strokeLinejoin="round"
              />
              <path
                d="M9 12l2 2 4-4"
                stroke="var(--color-accent)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
              />
            </svg>
          </div>
          <h1 className="font-display text-2xl" style={{ color: "var(--color-text-primary)" }}>
            AuditPilot
          </h1>
          <p className="text-xs mt-1 mono" style={{ color: "var(--color-text-muted)" }}>
            Navigating Compliance
          </p>
        </div>

        {/* Login card */}
        <div className="surface-card p-7">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="text-xs font-medium mb-1.5 block" style={{ color: "var(--color-text-secondary)" }}>
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="surface-input"
                required
                autoComplete="email"
                autoFocus
                data-testid="input-login-email"
              />
            </div>

            <div>
              <label className="text-xs font-medium mb-1.5 block" style={{ color: "var(--color-text-secondary)" }}>
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="surface-input pr-10"
                  required
                  autoComplete="current-password"
                  data-testid="input-login-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 transition-colors"
                  style={{ color: "var(--color-text-muted)" }}
                >
                  {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>

            {error && (
              <div
                className="text-xs px-3 py-2 rounded-lg"
                style={{
                  background: "color-mix(in srgb, var(--color-status-red) 8%, transparent)",
                  color: "var(--color-status-red)",
                  border: "1px solid color-mix(in srgb, var(--color-status-red) 20%, transparent)",
                }}
                data-testid="login-error"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 min-h-[44px] rounded-xl text-sm font-medium transition-all duration-160 disabled:opacity-50 disabled:cursor-not-allowed"
              style={{
                background: "var(--color-accent)",
                color: "var(--color-accent-fg)",
                border: "1px solid var(--color-accent)",
              }}
              data-testid="btn-login"
            >
              <LogIn size={15} />
              {loading ? "Signing in…" : "Sign In"}
            </button>
          </form>
        </div>

        {/* Footer */}
        <div className="mt-6 flex items-center justify-center gap-2">
          <Shield size={12} style={{ color: "var(--color-text-muted)" }} />
          <span className="text-[10px]" style={{ color: "var(--color-text-muted)" }}>
            Read-only access only. Credentials never stored.
          </span>
        </div>
      </div>
    </div>
  );
}
