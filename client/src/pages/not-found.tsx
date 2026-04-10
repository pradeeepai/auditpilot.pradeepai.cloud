import { Link } from "wouter";
import { Shield } from "lucide-react";

export default function NotFound() {
  return (
    <main className="flex flex-col items-center justify-center h-full gap-4">
      <Shield size={40} style={{ color: "var(--color-text-muted)" }} />
      <div className="text-center">
        <h1 className="font-display text-xl" style={{ color: "var(--color-text-primary)" }}>Page not found</h1>
        <p className="text-sm mt-1" style={{ color: "var(--color-text-muted)" }}>The page you're looking for doesn't exist.</p>
      </div>
      <Link href="/">
        <button
          className="min-h-[38px] px-4 rounded-lg text-sm border transition-all duration-160"
          style={{
            color: "var(--color-text-primary)",
            borderColor: "var(--color-border-subtle)",
          }}
        >
          Go Home
        </button>
      </Link>
    </main>
  );
}
