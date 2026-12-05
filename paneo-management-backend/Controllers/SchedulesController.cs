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
                        .ToList()))
                .ToListAsync();

            return Ok(schedules);
        }

        [Authorize(Policy = "SchedulerOnly")]
        [HttpPost("createSchedule")]
        public async Task<ActionResult> CreateSchedule(CreateScheduleDTO dto)
        {
            var workerExists = await _db.Workers.AnyAsync(w =>
                w.Id == dto.WorkerId && w.Status == WorkerStatus.Registered);

            if (!workerExists)
                return BadRequest("Worker nicht gefunden oder nicht registriert.");

            var deviceIds = dto.DeviceIds.Distinct().ToList();

            var devices = await _db.Devices
                .Where(d => deviceIds.Contains(d.Id))
                .ToListAsync();

            if (devices.Count != deviceIds.Count)
                return BadRequest("Mindestens ein Device wurde nicht gefunden.");

            var schedule = new Schedule
            {
                ScheduleName = dto.ScheduleName,
                ScheduleDescription = dto.ScheduleDescription,
                ScheduleDate = dto.ScheduleDate.UtcDateTime,
                WorkerId = dto.WorkerId,
                Devices = devices
            };

            _db.Schedules.Add(schedule);

            await _db.SaveChangesAsync();

            return StatusCode(StatusCodes.Status201Created, new { schedule.Id });
        }
    }
}
