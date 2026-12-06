import { api } from "../API/Api";

export const systemService = {
    gethealth: () => api.get("/api/v1/System/health"),
}