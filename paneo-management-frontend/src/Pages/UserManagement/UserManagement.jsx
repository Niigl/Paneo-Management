import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useUser } from "../../Auth/UserContext";
import { Banner } from "../../Components/AdminUi";
import { CreateUserDialog, SetPasswordDialog } from "./UserDialogs";
import { userManagementService } from "../../Services/userManagementService";
import PageHeader from "../../Layout/PageHeader";

const SOURCES = {
    local: { label: "Local", className: "bg-surface-subtle text-ink-body border-line" },
    keycloak: { label: "Keycloak", className: "bg-accent-warm text-accent-warm-strong border-transparent" },
    entra: { label: "Entra", className: "bg-primary-tint text-primary border-transparent" },
};

const FILTERS = ["all", ...Object.keys(SOURCES)];
const ROLES = ["User", "Admin", "Scheduler"];

export default function UserManagement() {
    const [users, setUsers] = useState(null);
    const [error, setError] = useState(null);
    const [search, setSearch] = useState("");
    const [filter, setFilter] = useState("all");
    const [creating, setCreating] = useState(false);
    const [passwordUser, setPasswordUser] = useState(null);
    const [notice, setNotice] = useState(null);
    const me = useUser();


    const loadUsers = useCallback(() => {
        return userManagementService
            .collectUsers()
            .then(setUsers)
            .catch((e) => setError(e.message));
    }, []);

    useEffect(() => {
        loadUsers();
    }, [loadUsers]);

    function done(message) {
        setCreating(false);
        setPasswordUser(null);
        setNotice(message);
        loadUsers();
    }

    async function handleRoleChange(user, newRole) {
        try {
            await userManagementService.updateUserRole(user.id, newRole);
            await loadUsers();
        } catch (e) {
            setError(e.message);
        }
    }

    const visible = useMemo(() => {
        if (!users) return [];
        const q = search.trim().toLowerCase();
        return users.filter((u) =>
            (filter === "all" || u.source?.toLowerCase() === filter) &&
            (!q || u.fullName?.toLowerCase().includes(q) || u.email?.toLowerCase().includes(q)));
    }, [users, search, filter]);

    function countOf(source) {
        if (!users) return 0;
        return source === "all" ? users.length : users.filter((u) => u.source?.toLowerCase() === source).length;
    }

    return (
        <section>
            <PageHeader
                title="User Management"
                description="Alle Benutzer aus lokaler Anmeldung, Keycloak und Entra."
                actions={
                    <>
                        <input
                            type="search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Name oder Email suchen"
                            aria-label="Benutzer suchen"
                            className="w-full rounded-xl border border-line bg-surface px-4 py-2.5 text-sm text-ink placeholder:text-ink-faint outline-none transition focus:border-primary focus:ring-4 focus:ring-primary-tint sm:w-72"
                        />
                        <button
                            type="button"
                            onClick={() => setCreating(true)}
                            className="shrink-0 cursor-pointer rounded-button bg-primary px-4 py-2.5 text-sm font-medium text-primary-fg transition-opacity hover:opacity-90"
                        >
                            Benutzer anlegen
                        </button>
                    </>
                }
            />

            {notice && <Banner type="success" onClose={() => setNotice(null)}>{notice}</Banner>}
            {creating && <CreateUserDialog roles={ROLES} onClose={() => setCreating(false)} onDone={done} />}
            {passwordUser && <SetPasswordDialog user={passwordUser} onClose={() => setPasswordUser(null)} onDone={done} />}

            {/* Source filter */}
            <div className="mb-4 flex flex-wrap gap-2">
                {FILTERS.map((f) => (
                    <button
                        key={f}
                        type="button"
                        onClick={() => setFilter(f)}
                        className={
                            "rounded-full border px-3 py-1 text-sm font-medium transition focus:outline-none focus:ring-4 focus:ring-primary-ring " +
                            (filter === f
                                ? "border-primary bg-primary text-on-primary"
                                : "border-line bg-surface text-ink-muted hover:text-ink")
                        }
                    >
                        {f === "all" ? "Alle" : SOURCES[f].label}
                        <span className="ml-1.5 opacity-70">{countOf(f)}</span>
                    </button>
                ))}
            </div>

            {error && (
                <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">{error}</p>
            )}

            {!error && (
                <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
                    {!users ? (
                        <p className="p-6 text-sm text-ink-muted">Loading...</p>
                    ) : visible.length === 0 ? (
                        <p className="p-6 text-sm text-ink-muted">Keine Benutzer gefunden.</p>
                    ) : (
                        <ul className="divide-y divide-line">
                            {visible.map((u) => (
                                <UserRow
                                    key={`${u.source}-${u.id}`}
                                    user={u}
                                    onRoleChange={handleRoleChange}
                                    isSelf={me?.provider === "local" && me.id === u.id}
                                    onSetPassword={setPasswordUser}
                                />
                            ))}
                        </ul>
                    )}
                </div>
            )}
        </section>
    );
}

function UserRow({ user, onRoleChange, isSelf, onSetPassword }) {
    const isLocal = user.source?.toLowerCase() === "local";
    const source = SOURCES[user.source?.toLowerCase()] ?? { label: user.source, className: "bg-surface-subtle text-ink-muted border-line" };

    return (
        <li className="flex items-center gap-4 px-4 py-3 transition hover:bg-surface-subtle sm:px-6">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary-tint text-sm font-semibold text-primary">
                {initials(user.fullName || user.email)}
            </span>

            <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{user.fullName || "–"}</p>
                <p className="truncate text-sm text-ink-muted">{user.email || "–"}</p>
            </div>

            <span className="hidden max-w-56 truncate font-mono text-xs text-ink-faint lg:block" title={user.id}>
                {user.id}
            </span>

            {isLocal && (isSelf ? (
                <Link to="/profile" className="shrink-0 text-sm text-muted underline-offset-2 hover:text-fg hover:underline">
                    Passwort ändern
                </Link>
            ) : (
                <button type="button" onClick={() => onSetPassword(user)} className="shrink-0 cursor-pointer text-sm text-muted underline-offset-2 hover:text-fg hover:underline">
                    Passwort ändern
                </button>
            ))}

            {isLocal ? (
                <select
                    value={user.role ?? "User"}
                    onChange={(e) => onRoleChange(user, e.target.value)}
                    aria-label={`Rolle für ${user.fullName || user.email}`}
                    className="shrink-0 rounded-lg border border-line bg-surface px-2 py-1 text-sm text-ink outline-none focus:border-primary focus:ring-4 focus:ring-primary-tint"
                >
                    {ROLES.map((r) => (
                        <option key={r} value={r}>{r}</option>
                    ))}
                </select>
            ) : (
                <span className="shrink-0 text-sm text-ink-faint">–</span>
            )}

            <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${source.className}`}>
                {source.label}
            </span>
        </li>
    );
}

function initials(text) {
    const parts = (text ?? "").split(/[\s@.]+/).filter(Boolean);
    return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}