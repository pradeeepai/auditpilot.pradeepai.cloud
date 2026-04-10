import { useState, useEffect, useCallback } from "react";
import { Switch, Route, Router } from "wouter";
import { useHashLocation } from "wouter/use-hash-location";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient, setAuthToken, apiRequest } from "./lib/queryClient";
import { Toaster } from "@/components/ui/toaster";
import Dashboard from "./pages/Dashboard";
import ScanPage from "./pages/ScanPage";
import ScanResults from "./pages/ScanResults";
import ChecklistEditor from "./pages/ChecklistEditor";
import BasicChecks from "./pages/BasicChecks";
import Login from "./pages/Login";
import NotFound from "./pages/not-found";
import Sidebar from "./components/Sidebar";

// Store token in a variable (not localStorage — blocked in iframes)
let storedToken: string | null = null;

function AuthenticatedApp({ onLogout }: { onLogout: () => void }) {
  return (
    <Router hook={useHashLocation}>
      <div className="flex h-screen overflow-hidden bg-background">
        <Sidebar onLogout={onLogout} />
        <div className="flex-1 overflow-y-auto overscroll-contain pt-14 md:pt-0">
          <Switch>
            <Route path="/" component={Dashboard} />
            <Route path="/scan" component={ScanPage} />
            <Route path="/scans/:id" component={ScanResults} />
            <Route path="/checklist" component={ChecklistEditor} />
            <Route path="/basic-checks" component={BasicChecks} />
            <Route component={NotFound} />
          </Switch>
        </div>
      </div>
      <Toaster />
    </Router>
  );
}

export default function App() {
  const [authed, setAuthed] = useState(false);
  const [checking, setChecking] = useState(true);

  // On mount, check if we still have a valid session
  useEffect(() => {
    if (storedToken) {
      setAuthToken(storedToken);
      // Verify token still works
      const API_BASE = "__PORT_5000__".startsWith("__") ? "" : "__PORT_5000__";
      fetch(`${API_BASE}/api/auth/me`, {
        headers: { Authorization: `Bearer ${storedToken}` },
      })
        .then((r) => {
          if (r.ok) {
            setAuthed(true);
          } else {
            storedToken = null;
            setAuthToken(null);
          }
        })
        .catch(() => {
          storedToken = null;
          setAuthToken(null);
        })
        .finally(() => setChecking(false));
    } else {
      setChecking(false);
    }
  }, []);

  const handleLogin = useCallback((token: string, _email: string) => {
    storedToken = token;
    setAuthToken(token);
    setAuthed(true);
  }, []);

  const handleLogout = useCallback(() => {
    const API_BASE = "__PORT_5000__".startsWith("__") ? "" : "__PORT_5000__";
    fetch(`${API_BASE}/api/auth/logout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${storedToken}` },
    }).catch(() => {});
    storedToken = null;
    setAuthToken(null);
    setAuthed(false);
    queryClient.clear();
  }, []);

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: "var(--color-bg-sidebar)" }}>
        <div className="w-6 h-6 rounded-full border-2 animate-spin" style={{ borderColor: "var(--color-accent)", borderTopColor: "transparent" }} />
      </div>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      {authed ? (
        <AuthenticatedApp onLogout={handleLogout} />
      ) : (
        <Login onLogin={handleLogin} />
      )}
    </QueryClientProvider>
  );
}
