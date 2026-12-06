import { api } from "../API/Api";

export const deviceService = {
    // [{ id, deviceName, deviceOS, createdAt, lastConnection, status, requestId, hostname, deviceIp,
    //    fingerprint, agentVersion, workerId, expiresAt, registeredAt, certNotAfter, rejectReason,
    //    uptimeSeconds, cpuUsagePercent, memoryTotalBytes, memoryUsedBytes }]
    collectDevices: () => api.get("/api/v1/DeviceManager/collectDevices"),
    addManualDevice: (deviceName, deviceOS) =>
        api.post("/api/v1/DeviceManager/addManualDevice", { deviceName, deviceOS }),
    deleteDevice: (id) => api.del(`/api/v1/DeviceManager/${id}/deleteDevice`),

    // Registration requests from the device agent (relayed by a worker)
    approveDevice: (requestId) => api.post(`/api/v1/DeviceManager/${requestId}/approve`),
    // body must match the backend DTO RejectDevice { RejectReason }
    rejectDevice: (requestId, rejectReason) =>
        api.post(`/api/v1/DeviceManager/${requestId}/reject`, { rejectReason }),
    revokeDevice: (id) => api.post(`/api/v1/DeviceManager/${id}/revoke`),
};
