import { api } from "../API/Api";

export const deviceService = {
    collectDevices: () => api.get("/api/v1/DeviceManager/collectDevices"),
    addManualDevice: (deviceName, deviceOS) =>
        api.post("/api/v1/DeviceManager/addManualDevice", { deviceName, deviceOS }),
    deleteDevice: (id) => api.del(`/api/v1/DeviceManager/${id}/deleteDevice`),
}