// src/Layout/Navigation.jsx
// Sidebar navigation. Add a page: new entry in NAV_ITEMS + a <Route> in App.jsx.
import { NavLink } from "react-router-dom";
import { logout } from "../Auth/Auth";
import { useUser } from "../Auth/UserContext";

const NAV_ITEMS = [
    { to: "/", label: "Dashboard", icon: HomeIcon, end: true },
    { to: "/users", label: "User Management", icon: UsersIcon },
    { to: "/devices", label: "Device Management", icon: DeviceIcon },
    { to: "/files", label: "Dateien", icon: FolderIcon },
    { to: "/workers", label: "Worker", icon: FolderIcon },
];

function linkClass({ isActive }) {
    return (
        "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition " +
        "focus:outline-none focus:ring-4 focus:ring-primary-ring " +
        (isActive
            ? "bg-primary-tint text-primary"
            : "text-ink-muted hover:bg-surface-subtle hover:text-ink")
    );
}

export default function Navigation() {
    const user = useUser();

    return (
        <nav className="flex h-full flex-col gap-6 p-4">
            <div className="flex items-center gap-2 px-3 pt-2">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-white text-sm font-bold text-on-primary">
                    <img src="/paneo-logo.png" alt="Logo von Paneo" />
                </span>
                <span className="text-base font-semibold tracking-tight text-ink">Paneo Management</span>
            </div>

            <ul className="flex flex-col gap-1">
                {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
                    <li key={to}>
                        <NavLink to={to} end={end} className={linkClass}>
                            <Icon />
                            {label}
                        </NavLink>
                    </li>
                ))}
            </ul>

            <div className="mt-auto flex flex-col gap-3 border-t border-line pt-4">
                {user && (
                    <div className="px-3">
                        <p className="truncate text-sm font-medium text-ink">{user.name}</p>
                        {user.provider && (
                            <p className="text-xs capitalize text-ink-muted">{user.provider}</p>
                        )}
                    </div>
                )}
                <button
                    type="button"
                    onClick={logout}
                    className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-ink-muted transition hover:bg-danger-bg hover:text-danger focus:outline-none focus:ring-4 focus:ring-line"
                >
                    <LogoutIcon />
                    Sign out
                </button>
            </div>
        </nav>
    );
}

function Icon({ children }) {
    return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {children}
        </svg>
    );
}

function HomeIcon() {
    return (
        <Icon>
            <path d="M3 10.5 12 3l9 7.5" />
            <path d="M5 9.5V21h14V9.5" />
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

function LogoutIcon() {
    return (
        <Icon>
            <path d="M15 4h4v16h-4" />
            <path d="M10 8l-4 4 4 4" />
            <path d="M6 12h10" />
        </Icon>
    );
}

function DeviceIcon() {
    return (
        <Icon>
            <path d="M4,6H20V16H4M20,18A2,2 0 0,0 22,16V6C22,4.89 21.1,4 20,4H4C2.89,4 2,4.89 2,6V16A2,2 0 0,0 4,18H0V20H24V18H20Z" />
        </Icon>
    )
}

function FolderIcon() {
    return (
        <Icon>
            <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" />
        </Icon>
    );
}
