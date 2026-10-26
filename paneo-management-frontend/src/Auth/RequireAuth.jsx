// src/RequireAuth.jsx
// Wrap any page that needs a login. This is only for the UI:
// the real protection is [Authorize] on your API.
import { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { getUser } from "./Auth";
import { UserContext } from "./UserContext";

export default function RequireAuth({ children }) {
    const [state, setState] = useState("loading"); // loading | ok | no
    const [user, setUser] = useState(null);
    const location = useLocation();

    useEffect(() => {
        getUser()
            .then((u) => {
                setUser(u);
                setState(u ? "ok" : "no");
            })
            .catch(() => setState("no"));
    }, []);

    if (state === "loading") return <p className="p-6 text-ink-muted">Loading...</p>;
    if (state === "no") return <Navigate to="/login" replace state={{ from: location }} />;
    return <UserContext.Provider value={user}>{children}</UserContext.Provider>;
}
