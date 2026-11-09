import { api } from "../API/Api";

export const workerService = {
    collectWorkers: () => api.get("/api/v1/Worker/GetWorker"),
    acceptWorker: (requestId) => api.post(`/api/v1/Worker/${requestId}/approve`),
    rejectWorker: (requestId) => api.post(`/api/v1/Worker/${requestId}/reject`),
};