using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using paneo_management_backend.DB;
using paneo_management_backend.DTOs;
using paneo_management_backend.Model;

namespace paneo_management_backend.Controllers
{
    [ApiController]
    [Route("/api/v1/[controller]")]
    public class DeviceManagerController : ControllerBase
    {
        private readonly ApplicationDbContext _db;

        public DeviceManagerController(ApplicationDbContext db)
        {
            _db = db;
        }

        [Authorize(Policy = "AdminOnly")]
        [HttpGet("collectDevices")]
        public async Task<IActionResult> GetAllDevices()
        {
            var device = await _db.Devices
                .AsNoTracking()
                .Select(d => new DevicesDto
                {
                    Id = d.Id,
                    DeviceName = d.DeviceName,
                    DeviceOS = d.DeviceOS,
                    CreatedAt = d.CreatedAt,
                    LastConnection = d.LastConnection,
                }).ToListAsync();

            return Ok(device);
        }

        [Authorize(Policy = "AdminOnly")]
        [HttpPost("addManualDevice")]
        public async Task<IActionResult> AddNewDevice([FromBody] createDeviceDto dto)
        {
            if (string.IsNullOrWhiteSpace(dto.DeviceName))
                return BadRequest("DeviceName ist erforderlich.");

            var device = new Devices
            {
                DeviceName = dto.DeviceName.Trim(),
                DeviceOS = dto.DeviceOS,
            };

            _db.Devices.Add(device);
            await _db.SaveChangesAsync();

            var result = new createDeviceDto
            {
                Id = device.Id,
                DeviceName = device.DeviceName,
                DeviceOS = device.DeviceOS,
            };

            return CreatedAtAction(nameof(AddNewDevice), new { id = device.Id }, result);
        }

        [Authorize(Policy = "AdminOnly")]
        [HttpDelete("{id:int}/deleteDevice")]
        public async Task<IActionResult> DeleteDevice(int id)
        {
            if (id <= 0)
                return BadRequest("Ungültige Device ID.");

            var device = await _db.Devices.FirstOrDefaultAsync(d => d.Id == id);

            if (device == null)
                return NotFound($"Gerät mit ID {{id}} wurde nicht gefunden.");

            _db.Devices.Remove(device);
            await _db.SaveChangesAsync();

            return NoContent();
        }
    }
}
