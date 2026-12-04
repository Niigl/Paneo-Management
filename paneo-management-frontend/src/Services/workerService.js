import { api } from "../API/Api";

export const workerService = {
    // [{ id, requestId, workerName, workerIp, fingerprint, status, createdAt, registeredAt, lastConnection, certNotAfter }]
    collectWorkers: () => api.get("/api/v1/Worker/GetWorker"),
    acceptWorker: (requestId) => api.post(`/api/v1/Worker/${requestId}/approve`),
    // body must match the backend DTO RejectWorker { RejectReason }
    rejectWorker: (requestId, rejectReason) =>
        api.post(`/api/v1/Worker/${requestId}/reject`, { rejectReason }),
    deleteWorker: (Id) => api.delete(`/api/v1/Worker/Delete/${Id}`),
};
