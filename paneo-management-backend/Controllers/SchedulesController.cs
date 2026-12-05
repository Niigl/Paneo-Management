using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using paneo_management_backend.DB;
using paneo_management_backend.DTOs;
using paneo_management_backend.Model;

namespace paneo_management_backend.Controllers
{
    [ApiController]
    [Route("api/v1/[controller]")]
    public class SchedulesController : ControllerBase
    {
        private readonly ApplicationDbContext _db;

        public SchedulesController(ApplicationDbContext db)
        {
            _db = db;
        }

        [Authorize(Policy = "SchedulerOnly")]
        [HttpGet("allSchedules")]
        public async Task<ActionResult<List<ScheduleDTO>>> GetAllSchedules()
        {
            var schedules = await _db.Schedules
                .AsNoTracking()
                .Select(s => new ScheduleDTO(
                    s.Id,
                    s.ScheduleName,
                    s.ScheduleDescription,
                    s.ScheduleDate,
                    s.WorkerId,
                    s.Worker!.WorkerName,
                    s.Devices
                        .Select(d => new DevicesDto
                        {
                            Id = d.Id,
                            DeviceName = d.DeviceName,
                            DeviceOS = d.DeviceOS,
                            CreatedAt = d.CreatedAt,
                            LastConnection = d.LastConnection
                        })
                        .ToList(),
                    s.Recurring == null ? null : new RecurringDTO
                    {
                        Frequency = s.Recurring.Frequency,
                        Interval = s.Recurring.Interval,
                        DaysOfWeek = s.Recurring.DaysOfWeek,
                        DayOfMonth = s.Recurring.DayOfMonth,
                        EndDate = s.Recurring.EndDate,
                        TimeZoneId = s.Recurring.TimeZoneId,
                        IsActive = s.Recurring.IsActive
                    }))
                .ToListAsync();

            return Ok(schedules);
        }

        [Authorize(Policy = "SchedulerOnly")]
        [HttpPost("createSchedule")]
        public async Task<ActionResult> CreateSchedule(CreateScheduleDTO dto)
        {
            var (devices, error) = await ValidateAsync(dto);
            if (error is not null)
                return BadRequest(error);

            var start = dto.ScheduleDate.UtcDateTime;

            var schedule = new Schedule
            {
                ScheduleName = dto.ScheduleName,
                ScheduleDescription = dto.ScheduleDescription,
                ScheduleDate = start,
                WorkerId = dto.WorkerId,
                Devices = devices
            };

            if (dto.Recurring is not null)
            {
                schedule.Recurring = new ScheduleRecurring { NextRunAt = start };
                ApplyRecurring(schedule.Recurring, dto.Recurring);
            }

            _db.Schedules.Add(schedule);
            await _db.SaveChangesAsync();

            return StatusCode(StatusCodes.Status201Created, new { schedule.Id });
        }

        [Authorize(Policy = "SchedulerOnly")]
        [HttpPut("updateSchedule/{id:int}")]
        public async Task<ActionResult> UpdateSchedule(int id, CreateScheduleDTO dto)
        {
            var schedule = await _db.Schedules
                .Include(s => s.Devices)
                .Include(s => s.Recurring)
                .FirstOrDefaultAsync(s => s.Id == id);

            if (schedule is null)
                return NotFound();

            var (devices, error) = await ValidateAsync(dto);
            if (error is not null)
                return BadRequest(error);

            var start = dto.ScheduleDate.UtcDateTime;

            if (dto.Recurring is null)
            {
                if (schedule.Recurring is not null)
                {
                    _db.Remove(schedule.Recurring);
                    schedule.Recurring = null;
                }
            }
            else
            {
                var old = schedule.Recurring;

                // NextRunAt nur zurücksetzen, wenn sich der Zeitplan ändert
                var timingChanged = old is null
                    || schedule.ScheduleDate != start
                    || old.Frequency != dto.Recurring.Frequency
                    || old.Interval != dto.Recurring.Interval
                    || old.DaysOfWeek != dto.Recurring.DaysOfWeek
                    || old.DayOfMonth != dto.Recurring.DayOfMonth
                    || old.TimeZoneId != dto.Recurring.TimeZoneId;

                schedule.Recurring ??= new ScheduleRecurring();
                ApplyRecurring(schedule.Recurring, dto.Recurring);

                if (timingChanged)
                    schedule.Recurring.NextRunAt = start;
            }

            schedule.ScheduleName = dto.ScheduleName;
            schedule.ScheduleDescription = dto.ScheduleDescription;
            schedule.ScheduleDate = start;
            schedule.WorkerId = dto.WorkerId;
            schedule.UpdatedAt = DateTime.UtcNow;

            schedule.Devices.Clear();
            foreach (var device in devices)
                schedule.Devices.Add(device);

            await _db.SaveChangesAsync();

            return NoContent();
        }

        [Authorize(Policy = "SchedulerOnly")]
        [HttpDelete("deleteSchedule/{id:int}")]
        public async Task<ActionResult> DeleteSchedule(int id)
        {
            // Wiederholung und Device-Zuordnungen werden per Cascade mitgelöscht
            var deleted = await _db.Schedules
                .Where(s => s.Id == id)
                .ExecuteDeleteAsync();

            return deleted == 0 ? NotFound() : NoContent();
        }

        private async Task<(List<Devices> Devices, string? Error)> ValidateAsync(CreateScheduleDTO dto)
        {
            var workerExists = await _db.Workers.AnyAsync(w =>
                w.Id == dto.WorkerId && w.Status == WorkerStatus.Registered);

            if (!workerExists)
                return ([], "Worker nicht gefunden oder nicht registriert.");

            var deviceIds = dto.DeviceIds.Distinct().ToList();

            var devices = await _db.Devices
                .Where(d => deviceIds.Contains(d.Id))
                .ToListAsync();

            if (devices.Count != deviceIds.Count)
                return ([], "Mindestens ein Device wurde nicht gefunden.");

            return (devices, ValidateRecurring(dto.ScheduleDate, dto.Recurring));
        }

        private static string? ValidateRecurring(DateTimeOffset start, RecurringDTO? r)
        {
            if (r is null)
                return null;

            if (!Enum.IsDefined(r.Frequency))
                return "Ungültige Frequency.";

            if (!TimeZoneInfo.TryFindSystemTimeZoneById(r.TimeZoneId, out var zone))
                return "Unbekannte Zeitzone.";

            if (r.EndDate < start)
                return "EndDate liegt vor dem Start.";

            var local = TimeZoneInfo.ConvertTime(start, zone);

            if (r.Frequency == RecurringFrequency.Week)
            {
                // DayOfWeek beginnt mit Sonntag, WeekDays mit Montag
                var startDay = (WeekDays)(1 << (((int)local.DayOfWeek + 6) % 7));

                if (((int)r.DaysOfWeek & ~127) != 0 || !r.DaysOfWeek.HasFlag(startDay))
                    return "DaysOfWeek muss gültig sein und den Wochentag des Starts enthalten.";
            }

            if (r.Frequency == RecurringFrequency.Month)
            {
                var daysInMonth = DateTime.DaysInMonth(local.Year, local.Month);

                if (r.DayOfMonth is null || local.Day != Math.Min(r.DayOfMonth.Value, daysInMonth))
                    return "DayOfMonth muss zum Tag des Starts passen.";
            }

            return null;
        }

        private static void ApplyRecurring(ScheduleRecurring target, RecurringDTO source)
        {
            target.Frequency = source.Frequency;
            target.Interval = source.Interval;
            target.DaysOfWeek = source.Frequency == RecurringFrequency.Week
                ? source.DaysOfWeek
                : WeekDays.None;
            target.DayOfMonth = source.Frequency == RecurringFrequency.Month
                ? source.DayOfMonth
                : null;
            target.EndDate = source.EndDate?.UtcDateTime;
            target.TimeZoneId = source.TimeZoneId;
            target.IsActive = source.IsActive;
        }
    }
}