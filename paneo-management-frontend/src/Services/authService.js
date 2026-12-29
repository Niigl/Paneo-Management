import { api } from "../API/Api";

export const authService = {
    // { enabled } - whether the login page offers self-registration
    registration: () => api.get("/api/v1/Auth/registration"),
    register: (fullName, email, password) => api.post("/api/v1/Auth/register", { fullName, email, password }),
    setRegistration: (enabled) => api.put("/api/v1/System/registration", { enabled }),
};
