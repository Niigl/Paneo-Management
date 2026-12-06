using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using paneo_management_backend.DB;
using paneo_management_backend.DTOs;
using paneo_management_backend.Model;
using paneo_management_backend.Services;
using paneo_management_backend.Grpc;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;

namespace paneo_management_backend.Controllers
{
    [ApiController]
    [Route("/api/v1/[controller]")]
    public class DeviceManagerController : ControllerBase
    {
        private static readonly TimeSpan DeviceCertValidity = TimeSpan.FromDays(365);

        private readonly ApplicationDbContext _db;
        private readonly CaService _ca;

        public DeviceManagerController(ApplicationDbContext db, CaService ca)
        {
            _db = db;
            _ca = ca;
        }

        /// <summary>
        /// Approves a device registration: signs the CSR with the CA (CN=device-{Id}, clientAuth only)
        /// and sets the status to Approved. The device picks the certificate up on its next poll.
        /// </summary>
        [Authorize(Policy = "AdminOnly")]
        [HttpPost("{requestId:guid}/approve")]
        public async Task<IActionResult> ApproveDevice(Guid requestId)
        {
            var device = await _db.Devices.SingleOrDefaultAsync(d => d.RequestId == requestId);
            if (device is null) return NotFound();

            if (device.Status != DeviceStatus.Pending)
                return Conflict($"Request is {device.Status}, not Pending");

            if (device.ExpiresAt < DateTime.UtcNow)
            {
                device.Status = DeviceStatus.Expired;
                await _db.SaveChangesAsync();
                return StatusCode(StatusCodes.Status410Gone, "Request expired");
            }

            var csr = CertificateRequest.LoadSigningRequestPem(
                device.CsrPem!, HashAlgorithmName.SHA256, CertificateRequestLoadOptions.Default);

            using var cert = await _ca.SignLeafAsync(
                csr.PublicKey, $"O=Paneo, OU=Device, CN={DeviceGatewayService.DeviceCnPrefix}{device.Id}",
                CaService.ClientAuthOid, DeviceCertValidity);

            device.CertPem = cert.ExportCertificatePem();
            device.CertThumbprint = cert.Thumbprint;
            device.CertSerial = cert.SerialNumber;
            device.CertNotAfter = cert.NotAfter.ToUniversalTime();
            device.Status = DeviceStatus.Approved;
            device.ApprovedAt = DateTime.UtcNow;
            device.ApprovedBy = User.Identity?.Name;

            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateConcurrencyException)
            {
                return Conflict("Device was changed by someone else, please reload");
            }

            return Ok(new { requestId = device.RequestId, deviceId = device.Id, status = device.Status.ToString() });
        }

        [Authorize(Policy = "AdminOnly")]
        [HttpPost("{requestId:guid}/reject")]
        public async Task<IActionResult> RejectDevice(Guid requestId, [FromBody] RejectDevice dto)
        {
            var device = await _db.Devices.SingleOrDefaultAsync(d => d.RequestId == requestId);
            if (device is null) return NotFound();

            if (device.Status != DeviceStatus.Pending)
                return Conflict($"Request is {device.Status}, not Pending");

            device.Status = DeviceStatus.Rejected;
            device.RejectAt = DateTime.UtcNow;
            device.RejectReason = dto.RejectReason;

            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateConcurrencyException)
            {
                return Conflict("Device was changed by someone else, please reload");
            }

            return Ok(new { requestId = device.RequestId, status = device.Status.ToString() });
        }

        /// <summary>Revokes an approved/registered device: the worker refuses its next hello.</summary>
        [Authorize(Policy = "AdminOnly")]
        [HttpPost("{id:int}/revoke")]
        public async Task<IActionResult> RevokeDevice(int id)
        {
            var device = await _db.Devices.SingleOrDefaultAsync(d => d.Id == id);
            if (device is null) return NotFound();

            if (device.Status is not (DeviceStatus.Approved or DeviceStatus.Registered))
                return Conflict($"Device is {device.Status}");

            device.Status = DeviceStatus.Revoked;

            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateConcurrencyException)
            {
                return Conflict("Device was changed by someone else, please reload");
            }

            return Ok(new { deviceId = device.Id, status = device.Status.ToString() });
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
                    Status = d.Status.ToString(),
                    RequestId = d.RequestId,
                    Hostname = d.Hostname,
                    DeviceIp = d.DeviceIp,
                    Fingerprint = d.Fingerprint,
                    AgentVersion = d.AgentVersion,
                    WorkerId = d.WorkerId,
                    WorkerName = d.Worker != null ? d.Worker.WorkerName : null,
                    ExpiresAt = d.ExpiresAt,
                    RegisteredAt = d.RegisteredAt,
                    CertNotAfter = d.CertNotAfter,
                    RejectReason = d.RejectReason,
                    UptimeSeconds = d.UptimeSeconds,
                    CpuUsagePercent = d.CpuUsagePercent,
                    MemoryTotalBytes = d.MemoryTotalBytes,
                    MemoryUsedBytes = d.MemoryUsedBytes,
                    Displays = d.Displays
                        .OrderBy(x => x.Connector)
                        .Select(x => new DeviceDisplayDto
                        {
                            Connector = x.Connector,
                            Name = x.Name,
                            Manufacturer = x.Manufacturer,
                            WidthPx = x.WidthPx,
                            HeightPx = x.HeightPx,
                            WidthMm = x.WidthMm,
                            HeightMm = x.HeightMm,
                            DiagonalInches = x.DiagonalInches,
                            ConnectedAt = x.ConnectedAt,
                        }).ToList(),
                }).ToListAsync();

            return Ok(device);
        }

        [Authorize(Policy = "AdminOnly")]
        [HttpPost("addManualDevice")]
        public async Task<IActionResult> AddNewDevice([FromBody] createDeviceDto dto)
        {
            if (string.IsNullOrWhiteSpace(dto.DeviceName))
                return BadRequest("DeviceName ist erforderlich.");

            var worker = await _db.Workers.AsNoTracking().SingleOrDefaultAsync(w => w.Id == dto.WorkerId);
            if (worker is null)
                return BadRequest("Worker wurde nicht gefunden.");
            if (worker.Status is not (WorkerStatus.Approved or WorkerStatus.Registered))
                return BadRequest($"Worker ist {worker.Status} und kann keine Geräte übernehmen.");

            var device = new Devices
            {
                DeviceName = dto.DeviceName.Trim(),
                DeviceOS = DeviceManagerDefaults.ManualDeviceOS,
                WorkerId = worker.Id,
            };

            var index = 1;
            foreach (var d in dto.Displays ?? new List<ManualDisplayDto>())
            {
                var (widthMm, heightMm) = PhysicalSize(d.DiagonalInches, d.WidthPx, d.HeightPx);
                device.Displays.Add(new DeviceDisplay
                {
                    // Agent devices use DRM connector names; manual ones get a stable placeholder.
                    Connector = $"manual-{index++}",
                    Name = string.IsNullOrWhiteSpace(d.Name) ? null : d.Name.Trim(),
                    DiagonalInches = (float)Math.Round(d.DiagonalInches, 1),
                    WidthPx = d.WidthPx,
                    HeightPx = d.HeightPx,
                    WidthMm = widthMm,
                    HeightMm = heightMm,
                });
            }

            _db.Devices.Add(device);
            await _db.SaveChangesAsync();

            var result = new createDeviceDto
            {
                Id = device.Id,
                DeviceName = device.DeviceName,
                DeviceOS = device.DeviceOS,
                CreatedAt = device.CreatedAt,
                WorkerId = device.WorkerId,
                Displays = dto.Displays,
            };

            return StatusCode(StatusCodes.Status201Created, result);
        }

        /// <summary>
        /// Width/height in mm from the diagonal and the aspect ratio of the resolution
        /// (16:9 if no resolution was given).
        /// </summary>
        private static (int WidthMm, int HeightMm) PhysicalSize(float diagonalInches, int widthPx, int heightPx)
        {
            double w = widthPx > 0 && heightPx > 0 ? widthPx : 16;
            double h = widthPx > 0 && heightPx > 0 ? heightPx : 9;
            var diagonalMm = diagonalInches * 25.4;
            var factor = diagonalMm / Math.Sqrt(w * w + h * h);
            return ((int)Math.Round(w * factor), (int)Math.Round(h * factor));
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
