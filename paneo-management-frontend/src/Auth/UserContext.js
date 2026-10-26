// src/Auth/UserContext.js
// The logged-in user ({ name, roles, provider }), provided by RequireAuth.
import { createContext, useContext } from "react";

export const UserContext = createContext(null);

export function useUser() {
    return useContext(UserContext);
}
