// src/RequireAuth.jsx
// Wrap any page that needs a login. This is only for the UI:
// the real protection is [Authorize] on your API.
import { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { getUser } from "./Auth";

export default function RequireAuth({ children }) {
    const [state, setState] = useState("loading"); // loading | ok | no
    const location = useLocation();

    useEffect(() => {
        getUser()
            .then((user) => setState(user ? "ok" : "no"))
            .catch(() => setState("no"));
    }, []);

    if (state === "loading") return <p>Loading...</p>;
    if (state === "no") return <Navigate to="/login" replace state={{ from: location }} />;
    return children;
}
