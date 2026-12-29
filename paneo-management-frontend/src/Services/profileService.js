import { api } from "../API/Api"

export const profileService = {
    me: () => api.get("/api/v1/Profile/me"),
    changePassword: (currentPassword, newPassword) =>
        api.put("/api/v1/Profile/password", { currentPassword, newPassword }),
}