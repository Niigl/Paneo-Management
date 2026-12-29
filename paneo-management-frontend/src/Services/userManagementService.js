import { api } from "../API/Api"

export const userManagementService = {
    // [{ id, source, fullName, email }] - id is the provider's user id, source "local" | "keycloak" | "entra"
    createUser: (user) => api.post("/api/v1/UsersManagement", user),
    setPassword: (id, password) => api.put(`/api/v1/UsersManagement/${id}/password`, { password }),
    collectUsers: () => api.get("/api/v1/UsersManagement/collectUser"),
    updateUserRole: (id, role) => api.put(`/api/v1/UsersManagement/${id}/role`, { role }),
}
