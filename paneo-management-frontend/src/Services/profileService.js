import { api } from "../API/Api"

export const profileService = {
    me: () => api.get("/api/v1/Profile/me")
}