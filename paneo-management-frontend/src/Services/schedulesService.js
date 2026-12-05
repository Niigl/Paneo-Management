import { api } from "../API/Api";

// Schedule (Antwort):
// { id, scheduleName, scheduleDescription, scheduleDate, workerId, workerName,
//   devices: [{ id, deviceName, deviceOS, createdAt, lastConnection }],
//   recurring: null | { frequency, interval, daysOfWeek, dayOfMonth, endDate, timeZoneId, isActive },
//   fileKeys: ["ordner/datei.mp4", …] }
//
// Body für create/update (CreateScheduleDTO):
// { scheduleName, scheduleDescription, scheduleDate (ISO mit Offset), workerId, deviceIds: [], fileKeys: [],
//   recurring: null | { frequency: "Hour"|"Day"|"Week"|"Month", interval, daysOfWeek: "Monday, Friday" | "None",
//                       dayOfMonth, endDate, timeZoneId, isActive } }
export const schedulesService = {
    collectSchedules: () => api.get("/api/v1/Schedules/allSchedules"),
    addSchedule: (schedule) => api.post("/api/v1/Schedules/createSchedule", schedule), // -> { id }
    updateSchedule: (id, schedule) => api.put(`/api/v1/Schedules/updateSchedule/${id}`, schedule), // -> 204
    deleteSchedule: (id) => api.del(`/api/v1/Schedules/deleteSchedule/${id}`), // -> 204
}
