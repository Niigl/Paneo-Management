using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using paneo_management_backend.DB;
using paneo_management_backend.DTOs;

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
    }
}
