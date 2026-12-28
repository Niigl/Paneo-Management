using Amazon.S3;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using paneo_management_backend.DB;
using paneo_management_backend.DTOs;
using paneo_management_backend.Model;
using System.Net;

namespace paneo_management_backend.Controllers
{
    [ApiController]
    [Route("api/v1/[controller]")]
    public class SchedulesController : ControllerBase
    {
        private readonly ApplicationDbContext _db;
        private readonly IAmazonS3 _s3;
        private readonly string _bucket;

        public SchedulesController(ApplicationDbContext db, IAmazonS3 s3, IConfiguration configuration)
        {
            _db = db;
            _s3 = s3;
            _bucket = configuration["S3:BucketName"]
                      ?? throw new InvalidOperationException("S3:BucketName fehlt!");
        }

        // Files a device can render: images (no SVG, it can carry script), videos and PDFs.
        private static readonly HashSet<string> ImageExtensions = new(StringComparer.OrdinalIgnoreCase)
            { ".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp" };
        private static readonly HashSet<string> VideoExtensions = new(StringComparer.OrdinalIgnoreCase)
            { ".mp4", ".webm", ".mov", ".mkv", ".avi" };

        private static bool IsVideo(string key) => VideoExtensions.Contains(Path.GetExtension(key));
        private static bool IsPdf(string key) => string.Equals(Path.GetExtension(key), ".pdf", StringComparison.OrdinalIgnoreCase);
        private static bool IsDisplayable(string key) =>
            ImageExtensions.Contains(Path.GetExtension(key)) || IsVideo(key) || IsPdf(key);

        private const float Epsilon = 0.01f;

        private async Task<string?> ValidateContentAsync(ScheduleContentDTO content)
        {
            if (content.EndMode == ContentEndMode.UntilTime && content.EndTime is null)
                return "Bitte eine Uhrzeit angeben, bis zu der der Inhalt angezeigt wird.";

            if (!TimeZoneInfo.TryFindSystemTimeZoneById(content.TimeZoneId, out _))
                return "Unbekannte Zeitzone für den Inhalt.";

            var zones = content.Zones;
            for (var i = 0; i < zones.Count; i++)
            {
                var z = zones[i];
                var label = $"Bereich {i + 1}";

                if (z.X + z.Width > 100 + Epsilon || z.Y + z.Height > 100 + Epsilon)
                    return $"{label} ragt über den Bildschirm hinaus.";

                for (var j = 0; j < i; j++)
                {
                    var o = zones[j];
                    var overlaps = z.X < o.X + o.Width - Epsilon && o.X < z.X + z.Width - Epsilon
                                && z.Y < o.Y + o.Height - Epsilon && o.Y < z.Y + z.Height - Epsilon;
                    if (overlaps)
                        return $"{label} überlappt Bereich {j + 1}.";
                }

                if (z.Mode == ZoneMode.Single && z.Items.Count != 1)
                    return $"{label}: Bei „Einzeln“ ist genau eine Datei erlaubt – für mehrere Dateien „Diashow“ wählen.";

                foreach (var item in z.Items)
                {
                    if (!IsDisplayable(item.FileKey))
                        return $"{label}: „{item.FileKey}“ kann nicht angezeigt werden (erlaubt: Bilder, Videos, PDF).";

                    if (z.Mode == ZoneMode.Slideshow && item.DurationSeconds is null && !IsVideo(item.FileKey))
                        return $"{label}: Für „{item.FileKey}“ fehlt die Anzeigedauer.";

                    if (item.PdfPageSeconds is not null && !IsPdf(item.FileKey))
                        return $"{label}: Seitenwechsel gibt es nur für PDFs.";
                }
            }

            var keys = zones.SelectMany(z => z.Items).Select(i => i.FileKey).ToList();
            return await ValidateFilesAsync(keys);
        }

        private async Task<string?> ValidateFilesAsync(List<string> keys)
        {
            foreach (var key in keys.Distinct())
            {
                if (string.IsNullOrWhiteSpace(key))
                    return "Leerer Dateiname.";

                try
                {
                    await _s3.GetObjectMetadataAsync(_bucket, key);
                }
                catch (AmazonS3Exception ex) when (ex.StatusCode == HttpStatusCode.NotFound)
                {
                    return $"Datei '{key}' nicht gefunden.";
                }
            }
            return null;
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
                    },
                    new ScheduleContentDTO
                    {
                        Layout = s.ContentLayout,
                        EndMode = s.ContentEndMode,
                        EndTime = s.ContentEndTime,
                        TimeZoneId = s.ContentTimeZoneId,
                        Zones = s.Zones
                            .OrderBy(z => z.Index)
                            .Select(z => new ScheduleZoneDTO
                            {
                                X = z.X,
                                Y = z.Y,
                                Width = z.Width,
                                Height = z.Height,
                                Mode = z.Mode,
                                Items = z.Items
                                    .OrderBy(i => i.Order)
                                    .Select(i => new ScheduleZoneItemDTO
                                    {
                                        FileKey = i.FileKey,
                                        DurationSeconds = i.DurationSeconds,
                                        Fit = i.Fit,
                                        PdfPageSeconds = i.PdfPageSeconds
                                    })
                                    .ToList()
                            })
                            .ToList()
                    },
                    s.Zones.SelectMany(z => z.Items).Select(i => i.FileKey).Distinct().ToList()))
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

            var contentError = await ValidateContentAsync(dto.Content);
            if (contentError is not null)
                return BadRequest(contentError);

            var start = dto.ScheduleDate.UtcDateTime;

            var schedule = new Schedule
            {
                ScheduleName = dto.ScheduleName,
                ScheduleDescription = dto.ScheduleDescription,
                ScheduleDate = start,
                WorkerId = dto.WorkerId,
                Devices = devices,
            };
            ApplyContent(schedule, dto.Content);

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
                .Include(s => s.Zones)
                    .ThenInclude(z => z.Items)
                .AsSplitQuery()
                .FirstOrDefaultAsync(s => s.Id == id);

            if (schedule is null)
                return NotFound();

            var (devices, error) = await ValidateAsync(dto);
            if (error is not null)
                return BadRequest(error);

            var contentError = await ValidateContentAsync(dto.Content);
            if (contentError is not null)
                return BadRequest(contentError);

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

            // Zones are replaced as a whole. The old rows are deleted in a first save, so the new
            // rows cannot collide with them on the unique (ScheduleId, Index) / (ZoneId, Order) indexes.
            await using var tx = await _db.Database.BeginTransactionAsync();
            _db.ScheduleZones.RemoveRange(schedule.Zones);
            schedule.Zones.Clear();
            await _db.SaveChangesAsync();

            ApplyContent(schedule, dto.Content);
            await _db.SaveChangesAsync();
            await tx.CommitAsync();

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

        private static void ApplyContent(Schedule target, ScheduleContentDTO source)
        {
            target.ContentLayout = source.Layout;
            target.ContentEndMode = source.EndMode;
            target.ContentEndTime = source.EndMode == ContentEndMode.UntilTime ? source.EndTime : null;
            target.ContentTimeZoneId = source.TimeZoneId;

            target.Zones = source.Zones
                .Select((z, index) => new ScheduleZone
                {
                    Index = index,
                    X = z.X,
                    Y = z.Y,
                    Width = z.Width,
                    Height = z.Height,
                    Mode = z.Mode,
                    Items = z.Items
                        .Select((i, order) => new ScheduleZoneItem
                        {
                            Order = order,
                            FileKey = i.FileKey,
                            // A single item stays on screen until the content ends: no duration
                            DurationSeconds = z.Mode == ZoneMode.Slideshow ? i.DurationSeconds : null,
                            Fit = i.Fit,
                            PdfPageSeconds = IsPdf(i.FileKey) ? i.PdfPageSeconds : null
                        })
                        .ToList()
                })
                .ToList();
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