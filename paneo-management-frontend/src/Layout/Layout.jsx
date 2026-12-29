// src/Layout/Layout.jsx
// App shell for all logged-in pages: sidebar navigation + page content (<Outlet />).
import { useState } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import Navigation from "./Navigation";
import { useUser } from "../Auth/UserContext";
import { canAccess } from "../Auth/access";

export default function Layout() {
    const [menuOpen, setMenuOpen] = useState(false);
    const { pathname } = useLocation();
    const user = useUser();
    const [lastPath, setLastPath] = useState(pathname);

    // close the mobile menu after navigating
    if (pathname !== lastPath) {
        setLastPath(pathname);
        setMenuOpen(false);
    }

    return (
        <div className="flex min-h-screen bg-bg text-left text-fg">
            {/* Sidebar (desktop) */}
            <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-fg/10 bg-bg md:block">
                <Navigation />
            </aside>

            {/* Sidebar (mobile, slides in) */}
            {menuOpen && (
                <div className="fixed inset-0 z-40 md:hidden">
                    <div className="absolute inset-0 bg-[#0d1b2a]/50 backdrop-blur-sm" onClick={() => setMenuOpen(false)} />
                    <aside className="absolute inset-y-0 left-0 w-64 border-r border-fg/10 bg-bg shadow-2xl">
                        <Navigation />
                    </aside>
                </div>
            )}

            <div className="flex min-w-0 flex-1 flex-col bg-surface/40">
                {/* Top bar (mobile) */}
                <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-fg/10 bg-bg/80 px-4 py-3 backdrop-blur md:hidden">
                    <button
                        type="button"
                        onClick={() => setMenuOpen(true)}
                        aria-label="Navigation öffnen"
                        className="grid h-9 w-9 cursor-pointer place-items-center rounded-button text-muted transition hover:bg-fg/[0.05] hover:text-fg"
                    >
                        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
                            strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                            <path d="M4 7h16M4 12h16M4 17h16" />
                        </svg>
                    </button>
                    <img src="/paneo-logo.png" alt="" className="h-5 w-5 dark:invert" />
                    <span className="text-sm font-semibold">Paneo</span>
                </header>

                <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 md:px-10 md:py-10">
                    {/* typed-in or bookmarked URLs of other roles go to the dashboard */}
                    {canAccess(user, pathname) ? <Outlet /> : <Navigate to="/" replace />}
                </main>
            </div>
        </div>
    );
}
