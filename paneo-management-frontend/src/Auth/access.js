// Which role sees which area. Mirrors the backend policies; paths not listed are open to every
// logged-in user. This only tidies up the UI - the backend has to enforce the permissions itself.
const AREAS = {
    "/schedules": ["Admin", "Scheduler", "User"],
    "/devices": ["Admin"],
    "/workers": ["Admin"],
    "/files": ["Admin", "Scheduler", "User"],
    "/users": ["Admin"],
    "/system": ["Admin"],
    "/vault": ["Admin"],
};

export function hasRole(user, ...roles) {
    return roles.some((role) => user?.roles?.includes(role));
}

// Sub pages ("/devices/5") follow their area ("/devices").
export function canAccess(user, path) {
    const area = `/${path.split("/")[1] ?? ""}`.toLowerCase();
    const roles = AREAS[area];
    return !roles || hasRole(user, ...roles);
}
