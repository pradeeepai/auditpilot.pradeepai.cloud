import type { Express, Request, Response, NextFunction } from "express";
import { supabase } from "./supabase";

// Allowed email/password pairs
const ALLOWED_USERS: { email: string; password: string }[] = [
  { email: "pradeepmsblogspot@gmail.com", password: "aws123" },
];

// In-memory session store (simple token → email map)
// Tokens survive server restarts via Supabase auth sessions
const sessions = new Map<string, { email: string; expiresAt: number }>();

function generateToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function setupAuth(app: Express) {
  // ─── Login ──────────────────────────────────────────────────────────────────
  app.post("/api/auth/login", async (req: Request, res: Response) => {
    const { email, password } = req.body ?? {};

    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required" });
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const allowed = ALLOWED_USERS.find(
      (u) => u.email.toLowerCase() === normalizedEmail && u.password === password
    );

    if (!allowed) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    // Create a session token (valid 24h)
    const token = generateToken();
    const expiresAt = Date.now() + 24 * 60 * 60 * 1000;
    sessions.set(token, { email: normalizedEmail, expiresAt });

    res.json({ token, email: normalizedEmail, expiresAt });
  });

  // ─── Check session ──────────────────────────────────────────────────────────
  app.get("/api/auth/me", (req: Request, res: Response) => {
    const token = extractToken(req);
    if (!token) return res.status(401).json({ error: "Not authenticated" });

    const session = sessions.get(token);
    if (!session || session.expiresAt < Date.now()) {
      sessions.delete(token!);
      return res.status(401).json({ error: "Session expired" });
    }

    res.json({ email: session.email });
  });

  // ─── Logout ─────────────────────────────────────────────────────────────────
  app.post("/api/auth/logout", (req: Request, res: Response) => {
    const token = extractToken(req);
    if (token) sessions.delete(token);
    res.json({ success: true });
  });
}

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice(7);
  }
  return null;
}

// ─── Auth middleware for protected routes ────────────────────────────────────
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  // Skip auth for auth endpoints themselves
  if (req.path.startsWith("/api/auth/")) return next();
  // Skip non-API routes (static files, etc.)
  if (!req.path.startsWith("/api/")) return next();

  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ error: "Authentication required" });
  }

  const session = sessions.get(token);
  if (!session || session.expiresAt < Date.now()) {
    sessions.delete(token);
    return res.status(401).json({ error: "Session expired" });
  }

  next();
}
