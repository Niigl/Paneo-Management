import { api } from "../API/Api";

// Schedule (Antwort):
// { id, scheduleName, scheduleDescription, scheduleDate, workerId, workerName,
//   devices: [{ id, deviceName, deviceOS, createdAt, lastConnection }],
//   recurring: null | { frequency, interval, daysOfWeek, dayOfMonth, endDate, timeZoneId, isActive },
//   content: { layout, endMode: "UntilNextSchedule"|"UntilTime", endTime: "18:00:00"|null, timeZoneId,
//              zones: [{ x, y, width, height (Prozent), mode: "Single"|"Slideshow",
//                        items: [{ fileKey, durationSeconds, fit: "Contain"|"Cover"|"Stretch", pdfPageSeconds }] }] },
//   fileKeys: ["ordner/datei.mp4", …] }  // alle Dateien des Inhalts (abgeleitet)
//
// Body für create/update (CreateScheduleDTO):
// { scheduleName, scheduleDescription, scheduleDate (ISO mit Offset), workerId, deviceIds: [], content: {…} (Pflicht),
//   recurring: null | { frequency: "Hour"|"Day"|"Week"|"Month", interval, daysOfWeek: "Monday, Friday" | "None",
//                       dayOfMonth, endDate, timeZoneId, isActive } }
export const schedulesService = {
    collectSchedules: () => api.get("/api/v1/Schedules/allSchedules"),
    addSchedule: (schedule) => api.post("/api/v1/Schedules/createSchedule", schedule), // -> { id }
    updateSchedule: (id, schedule) => api.put(`/api/v1/Schedules/updateSchedule/${id}`, schedule), // -> 204
    deleteSchedule: (id) => api.del(`/api/v1/Schedules/deleteSchedule/${id}`), // -> 204
}
