import { api } from "../API/Api";

export const deviceService = {
    // [{ id, deviceName, deviceOS, createdAt, lastConnection, status, requestId, hostname, deviceIp,
    //    fingerprint, agentVersion, workerId, workerName, expiresAt, registeredAt, certNotAfter, rejectReason,
    //    uptimeSeconds, cpuUsagePercent, memoryTotalBytes, memoryUsedBytes,
    //    displays: [{ connector, name, manufacturer, widthPx, heightPx, widthMm, heightMm, diagonalInches, connectedAt }] }]
    collectDevices: () => api.get("/api/v1/DeviceManager/collectDevices"),
    // Manual devices are always type "custom"; displays: [{ name, diagonalInches, widthPx, heightPx }]
    addManualDevice: (deviceName, workerId, displays = []) =>
        api.post("/api/v1/DeviceManager/addManualDevice", { deviceName, workerId, displays }),
    deleteDevice: (id) => api.del(`/api/v1/DeviceManager/${id}/deleteDevice`),

    // Registration requests from the device agent (relayed by a worker)
    approveDevice: (requestId) => api.post(`/api/v1/DeviceManager/${requestId}/approve`),
    // body must match the backend DTO RejectDevice { RejectReason }
    rejectDevice: (requestId, rejectReason) =>
        api.post(`/api/v1/DeviceManager/${requestId}/reject`, { rejectReason }),
    revokeDevice: (id) => api.post(`/api/v1/DeviceManager/${id}/revoke`),
};
