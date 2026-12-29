// src/Layout/Navigation.jsx
// Sidebar navigation. Add a page: new entry in NAV_SECTIONS + a <Route> in App.jsx.
import { useState } from "react";
import { NavLink } from "react-router-dom";
import { logout } from "../Auth/Auth";
import { useUser } from "../Auth/UserContext";
import { canAccess } from "../Auth/access";
import { getTheme, setTheme } from "../styles/themeMode";

const NAV_SECTIONS = [
    {
        title: "Übersicht",
        items: [
            { to: "/", label: "Dashboard", icon: HomeIcon, end: true },
            { to: "/schedules", label: "Zeitpläne", icon: CalendarIcon },
        ],
    },
    {
        title: "Verwaltung",
        items: [
            { to: "/devices", label: "Geräte", icon: DeviceIcon },
            { to: "/workers", label: "Worker", icon: ServerIcon },
            { to: "/files", label: "Dateien", icon: FolderIcon },
            { to: "/users", label: "Benutzer", icon: UsersIcon },
        ],
    },
    {
        title: "Infrastruktur",
        items: [
            { to: "/system", label: "System", icon: PulseIcon },
            { to: "/vault", label: "Vault", icon: KeyIcon },
        ],
    },
];

function linkClass({ isActive }) {
    return (
        "group relative flex items-center gap-3 rounded-button px-3 py-2 text-sm font-medium transition " +
        "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15 " +
        (isActive
            ? "bg-fg/[0.06] text-fg"
            : "text-muted hover:bg-fg/[0.04] hover:text-fg")
    );
}

function initials(name = "") {
    return name
        .split(/[\s@.]+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase())
        .join("") || "?";
}

export default function Navigation() {
    const user = useUser();
    const [theme, setThemeState] = useState(getTheme);

    // Only the areas the role may open; sections without any entry disappear.
    const sections = NAV_SECTIONS
        .map((section) => ({ ...section, items: section.items.filter((item) => canAccess(user, item.to)) }))
        .filter((section) => section.items.length > 0);

    function toggleTheme() {
        const next = theme === "dark" ? "light" : "dark";
        setTheme(next);
        setThemeState(next);
    }

    return (
        <nav className="flex h-full flex-col p-4">
            <div className="flex items-center gap-3 px-2 pb-6 pt-2">
                <span className="grid h-9 w-9 place-items-center rounded-button bg-surface">
                    <img src="/paneo-logo.png" alt="" className="h-5 w-5 dark:invert" />
                </span>
                <div className="leading-tight">
                    <p className="text-sm font-semibold tracking-tight text-fg">Paneo</p>
                    <p className="text-xs text-muted">Management</p>
                </div>
            </div>

            <div className="flex flex-col gap-6">
                {sections.map((section) => (
                    <div key={section.title}>
                        <p className="px-3 pb-2 text-[11px] font-medium uppercase tracking-wider text-muted/80">
                            {section.title}
                        </p>
                        <ul className="flex flex-col gap-0.5">
                            {section.items.map(({ to, label, icon: Icon, end }) => (
                                <li key={to}>
                                    <NavLink to={to} end={end} className={linkClass}>
                                        {({ isActive }) => (
                                            <>
                                                {isActive && (
                                                    <span className="absolute -left-4 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-accent" />
                                                )}
                                                <Icon />
                                                {label}
                                            </>
                                        )}
                                    </NavLink>
                                </li>
                            ))}
                        </ul>
                    </div>
                ))}
            </div>

            <div className="mt-auto flex flex-col gap-2 pt-6">
                <button
                    type="button"
                    onClick={toggleTheme}
                    className="flex cursor-pointer items-center gap-3 rounded-button px-3 py-2 text-sm font-medium text-muted transition hover:bg-fg/[0.04] hover:text-fg"
                >
                    {theme === "dark" ? <SunIcon /> : <MoonIcon />}
                    {theme === "dark" ? "Heller Modus" : "Dunkler Modus"}
                </button>

                <div className="flex items-center gap-3 rounded-card border border-fg/10 bg-bg p-3">
                    <NavLink to="/profile" title="Profil" className="flex min-w-0 flex-1 items-center gap-3 rounded-md transition hover:opacity-80 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent/15 text-xs font-semibold text-accent">
                            {initials(user?.name)}
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-fg">{user?.name ?? "Unbekannt"}</span>
                            {user?.provider && (
                                <span className="block truncate text-xs capitalize text-muted">{user.provider}</span>
                            )}
                        </span>
                    </NavLink>
                    <button
                        type="button"
                        onClick={logout}
                        aria-label="Abmelden"
                        title="Abmelden"
                        className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-md text-muted transition hover:bg-danger/10 hover:text-danger"
                    >
                        <LogoutIcon />
                    </button>
                </div>
            </div>
        </nav>
    );
}

function Icon({ children }) {
    return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
            strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {children}
        </svg>
    );
}

function HomeIcon() {
    return (
        <Icon>
            <rect x="3" y="3" width="7" height="9" rx="1.5" />
            <rect x="14" y="3" width="7" height="5" rx="1.5" />
            <rect x="14" y="12" width="7" height="9" rx="1.5" />
            <rect x="3" y="16" width="7" height="5" rx="1.5" />
        </Icon>
    );
}

function CalendarIcon() {
    return (
        <Icon>
            <rect x="3" y="5" width="18" height="16" rx="2" />
            <path d="M3 10h18M8 3v4M16 3v4" />
        </Icon>
    );
}

function KeyIcon() {
    return (
        <Icon>
            <circle cx="8" cy="15" r="4" />
            <path d="m10.8 12.2 8.7-8.7M16 7l2.5 2.5M14 9l2 2" />
        </Icon>
    );
}

function PulseIcon() {
    return (
        <Icon>
            <path d="M3 12h4l3-8 4 16 3-8h4" />
        </Icon>
    );
}

function UsersIcon() {
    return (
        <Icon>
            <circle cx="9" cy="8" r="3.5" />
            <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
            <path d="M16 4.5a3.5 3.5 0 0 1 0 7" />
            <path d="M18 14a6.5 6.5 0 0 1 3.5 6" />
        </Icon>
    );
}

function DeviceIcon() {
    return (
        <Icon>
            <rect x="3" y="4" width="18" height="12" rx="2" />
            <path d="M8 20h8M12 16v4" />
        </Icon>
    );
}

function ServerIcon() {
    return (
        <Icon>
            <rect x="3" y="4" width="18" height="7" rx="2" />
            <rect x="3" y="13" width="18" height="7" rx="2" />
            <path d="M7 7.5h.01M7 16.5h.01" />
        </Icon>
    );
}

function FolderIcon() {
    return (
        <Icon>
            <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" />
        </Icon>
    );
}

function LogoutIcon() {
    return (
        <Icon>
            <path d="M15 4h4v16h-4" />
            <path d="M10 8l-4 4 4 4" />
            <path d="M6 12h10" />
        </Icon>
    );
}

function MoonIcon() {
    return (
        <Icon>
            <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
        </Icon>
    );
}

function SunIcon() {
    return (
        <Icon>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </Icon>
    );
}
