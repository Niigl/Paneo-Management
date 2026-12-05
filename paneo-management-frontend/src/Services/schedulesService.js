import { api } from "../API/Api";

export const schedulesService = {
    // [{ id, scheduleName, scheduleDescription, scheduleDate, workerId, workerName, devices: [{ id, deviceName, deviceOS, createdAt, lastConnection }] }]
    collectSchedules: () => api.get("/api/v1/Schedules/allSchedules"),
    // schedule: { scheduleName, scheduleDescription, scheduleDate (ISO mit Offset), workerId, deviceIds: [] } -> { id }
    addSchedule: (schedule) =>
        api.post("/api/v1/Schedules/createSchedule", schedule),
}
