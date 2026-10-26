import { api } from "../API/Api";

export const deviceService = {
    collectDevices: () => api.get("/api/v1/DeviceManager/collectDevices"),
}