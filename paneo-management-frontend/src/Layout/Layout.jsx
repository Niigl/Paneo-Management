// src/Layout/Layout.jsx
// App shell for all logged-in pages: sidebar navigation + page content (<Outlet />).
import { useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import Navigation from "./Navigation";

export default function Layout() {
    const [menuOpen, setMenuOpen] = useState(false);
    const { pathname } = useLocation();
    const [lastPath, setLastPath] = useState(pathname);

    // close the mobile menu after navigating
    if (pathname !== lastPath) {
        setLastPath(pathname);
        setMenuOpen(false);
    }

    return (
        <div className="flex min-h-screen bg-surface-subtle text-left text-ink-body">
            {/* Sidebar (desktop) */}
            <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-line bg-surface md:block">
                <Navigation />
            </aside>

            {/* Sidebar (mobile, slides in) */}
            {menuOpen && (
                <div className="fixed inset-0 z-40 md:hidden">
                    <div className="absolute inset-0 bg-ink/40" onClick={() => setMenuOpen(false)} />
                    <aside className="absolute inset-y-0 left-0 w-64 border-r border-line bg-surface shadow-xl">
                        <Navigation />
                    </aside>
                </div>
            )}

            <div className="flex min-w-0 flex-1 flex-col">
                {/* Top bar (mobile) */}
                <header className="flex items-center gap-3 border-b border-line bg-surface px-4 py-3 md:hidden">
                    <button
                        type="button"
                        onClick={() => setMenuOpen(true)}
                        aria-label="Open navigation"
                        className="rounded-lg p-2 text-ink-muted transition hover:bg-surface-subtle hover:text-ink focus:outline-none focus:ring-4 focus:ring-line"
                    >
                        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
                            strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                            <path d="M4 7h16M4 12h16M4 17h16" />
                        </svg>
                    </button>
                    <span className="font-semibold text-ink">Paneo Management</span>
                </header>

                <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 md:px-8">
                    <Outlet />
                </main>
            </div>
        </div>
    );
}
