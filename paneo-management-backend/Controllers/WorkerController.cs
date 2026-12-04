using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using paneo_management_backend.DB;
using paneo_management_backend.DTOs;
using paneo_management_backend.Model;
using paneo_management_backend.Services;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;

namespace paneo_management_backend.Controllers
{
    [ApiController]
    [Route("api/v1/[controller]")]
    public class WorkerController : ControllerBase
    {
        private readonly ApplicationDbContext _db;
        private readonly CaService _ca;

        public WorkerController(ApplicationDbContext db, CaService ca)
        {
            _db = db;
            _ca = ca;
        }

        [HttpPost("Hello")]
        [RequestSizeLimit(16_384)]
        public async Task<IActionResult> Hello([FromBody] HelloRequest dto)
        {
            var pendingCount = await _db.Workers.CountAsync(x => x.Status == WorkerStatus.Pending);
            if (pendingCount >= 100)
                return StatusCode(StatusCodes.Status429TooManyRequests, "Too many pending requests");

            CertificateRequest csr;
            try
            {
                csr = CertificateRequest.LoadSigningRequestPem(
                    dto.CsrPem, HashAlgorithmName.SHA256, CertificateRequestLoadOptions.Default);
            }
            catch (CryptographicException)
            {
                return BadRequest("Invalid CSR");
            }

            var fingerprint = Convert.ToHexString(
                SHA256.HashData(csr.PublicKey.ExportSubjectPublicKeyInfo()))[..12];

            var requestId = Guid.NewGuid();
            var pollSecret = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
            var secretHash = SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(pollSecret));

            var worker = new Worker
            {
                RequestId = requestId,
                WorkerName = dto.WorkerName.Trim(),
                WorkerIp = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                CsrPem = dto.CsrPem,
                WorkerFingerprint = fingerprint,
                PollSecretHash = secretHash,
                Status = WorkerStatus.Pending,
                CreatedAt = DateTime.UtcNow,
                ExpiresAt = DateTime.UtcNow.AddHours(24)
            };

            _db.Workers.Add(worker);
            await _db.SaveChangesAsync();

            return Ok(new HelloResponse(requestId, pollSecret));
        }

        [HttpGet("GetWorker")]
        [Authorize]
        public async Task<ActionResult<List<WorkerListItem>>> GetAllWorker([FromQuery] WorkerStatus? status)
        {
            var query = _db.Workers.AsNoTracking();

            if (status is not null)
                query = query.Where(x => x.Status == status);

            var workers = await query
                .OrderByDescending(x => x.CreatedAt)
                .Select(x => new WorkerListItem(
                    x.Id,
                    x.RequestId,
                    x.WorkerName,
                    x.WorkerIp,
                    x.WorkerFingerprint,
                    x.Status.ToString(),
                    x.CreatedAt,
                    x.RegisteredAt,
                    x.LastConnection,
                    x.CertNotAfter))
                .ToListAsync();

            return Ok(workers);
        }

        [HttpPost("{requestId:guid}/approve")]
        [Authorize]
        public async Task<IActionResult> Approve(Guid requestId)
        {
            var worker = await _db.Workers.SingleOrDefaultAsync(x => x.RequestId == requestId);
            if(worker == null) return NotFound();

            if (worker.Status != WorkerStatus.Pending)
                return Conflict($"Request is {worker.Status}, not Pending");

            if (worker.ExpiresAt < DateTime.UtcNow)
            {
                worker.Status = WorkerStatus.Expired;
                await _db.SaveChangesAsync();
                return StatusCode(StatusCodes.Status410Gone, "Request expired");
            }

            var csr = CertificateRequest.LoadSigningRequestPem(
                worker.CsrPem, HashAlgorithmName.SHA256, CertificateRequestLoadOptions.Default);

            var req = new CertificateRequest(
                new X500DistinguishedName($"CN={worker.Id}"), csr.PublicKey, HashAlgorithmName.SHA256);

            req.CertificateExtensions.Add(new X509BasicConstraintsExtension(false, false, 0, true));
            req.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.DigitalSignature, true));
            req.CertificateExtensions.Add(new X509EnhancedKeyUsageExtension(
                new OidCollection { new Oid("1.3.6.1.5.5.7.3.2") }, true));

            using var ca = await _ca.LoadCaActiveAsync();
            var serial = RandomNumberGenerator.GetBytes(16);
            var notBefore = DateTimeOffset.UtcNow.AddMinutes(-5);
            var notAfter = DateTimeOffset.UtcNow.AddDays(30);

            req.CertificateExtensions.Add(new X509SubjectKeyIdentifierExtension(req.PublicKey, false));
            req.CertificateExtensions.Add(
                X509AuthorityKeyIdentifierExtension.CreateFromCertificate(
                    ca, includeKeyIdentifier: true, includeIssuerAndSerial: false));

            using var caEc = ca.GetECDsaPrivateKey();
            using var caRsa = caEc is null ? ca.GetRSAPrivateKey() : null;

            X509SignatureGenerator generator = caEc is not null
                ? X509SignatureGenerator.CreateForECDsa(caEc)
                : X509SignatureGenerator.CreateForRSA(
                    caRsa ?? throw new InvalidOperationException("CA hat keinen privaten Schlüssel"),
                    RSASignaturePadding.Pkcs1);

            using var cert = req.Create(ca.SubjectName, generator, notBefore, notAfter, serial);

            worker.CertPem = cert.ExportCertificatePem();
            worker.CertThumbprint = cert.Thumbprint;
            worker.CertSerial = Convert.ToHexString(serial);
            worker.CertNotAfter = notAfter.UtcDateTime;
            worker.Status = WorkerStatus.Approved;
            worker.ApprovedAt = DateTime.UtcNow;
            worker.ApprovedBy = User.Identity?.Name;

            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateConcurrencyException)
            {
                return Conflict("Worker was change by someone else, please reload");
            }

            return Ok(new { requestId = worker.RequestId, status = worker.Status.ToString() });
        }

        [HttpPost("{requestId:guid}/reject")]
        [Authorize]
        public async Task<IActionResult> Reject(Guid requestId, [FromBody] RejectWorker dto)
        {
            var worker = await _db.Workers.SingleOrDefaultAsync(x => x.RequestId == requestId);

            if (worker == null) return NotFound();

            if (worker.Status != WorkerStatus.Pending)
                return Conflict($"Request is {worker.Status}, not Pending");

            if (worker.ExpiresAt < DateTime.UtcNow)
            {
                worker.Status = WorkerStatus.Expired;
                await _db.SaveChangesAsync();
                return StatusCode(StatusCodes.Status410Gone, "Request expired");
            }

            worker.Status = WorkerStatus.Rejected;
            worker.RejectAt = DateTime.UtcNow;
            worker.RejectReason = dto.RejectReason;

            try
            {
                await _db.SaveChangesAsync();
            }
            catch (DbUpdateConcurrencyException)
            {
                return Conflict("Worker was change by someone else, please reload");
            }

            return Ok(new { requestId = worker.RequestId, status = worker.Status.ToString() });

        }

        [HttpGet("Request/{requestId:guid}")]
        public async Task<IActionResult> GetRequest(
            Guid requestId,
            [FromHeader(Name = "X-Poll-Secret")] string? pollSecret)
        {
            if (string.IsNullOrWhiteSpace(pollSecret) || pollSecret.Length > 128)
                return Unauthorized();

            var worker = await _db.Workers
                .AsNoTracking()
                .FirstOrDefaultAsync(x => x.RequestId == requestId);

            var provided = SHA256.HashData(Encoding.UTF8.GetBytes(pollSecret));
            var expected = worker?.PollSecretHash ?? new byte[32];
            var valid = CryptographicOperations.FixedTimeEquals(provided, expected);

            if (worker is null || !valid)
                return NotFound();

            if (worker.Status != WorkerStatus.Approved)
                return Ok(new PollResponse(worker.Status.ToString(), null, null));

            if (string.IsNullOrEmpty(worker.CertPem))
                return StatusCode(StatusCodes.Status500InternalServerError, "Approved, but certificate missing");

            using var ca = await _ca.LoadCaActiveAsync();
            return Ok(new PollResponse(
                "Approved",
                ca.ExportCertificatePem(),
                worker.CertPem)
            );
        }

        [HttpDelete("Delete/{id}")]
        public async Task<IActionResult> DeleteWorker(int id)
        {
            var db = _db.Workers;

            var worker = await db
                .FirstOrDefaultAsync(x => x.Id == id);

            if (worker is null)
            {
                return NotFound();
            }

            db.Remove(worker);

            await _db.SaveChangesAsync();

            return Ok(new RemoveWorker
            {
                Id = worker.Id,
                WorkerName = worker.WorkerName
            });
        }

    }
}