import { api } from "../API/Api"

export const userManagementService = {
    // [{ id, source, fullName, email }] - id is the provider's user id, source "local" | "keycloak" | "entra"
    collectUsers: () => api.get("/api/v1/UsersManagement/collectUser")
}
