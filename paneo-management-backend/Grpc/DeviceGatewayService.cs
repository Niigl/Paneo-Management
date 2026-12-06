using System.Globalization;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using Grpc.Core;
using Microsoft.EntityFrameworkCore;
using paneo_management_backend.DB;
using paneo_management_backend.Model;
using paneo_management_backend.Services;

namespace paneo_management_backend.Grpc
{
    /// <summary>
    /// Device registration, relayed by registered workers over the worker mTLS port.
    /// Every call is authenticated as a worker first (client certificate -> worker row).
    /// </summary>
    public sealed class DeviceGatewayService : DeviceGateway.DeviceGatewayBase
    {
        /// <summary>Length of the fingerprint the device prints to its log (hex chars of SHA-256(SPKI)).</summary>
        public const int FingerprintLength = 8;
        public const string DeviceCnPrefix = "device-";

        private const int MaxPendingDevices = 100;
        private static readonly TimeSpan RequestLifetime = TimeSpan.FromHours(24);
        private static readonly TimeSpan ServerCertValidity = TimeSpan.FromDays(90);

        private readonly ApplicationDbContext _db;
        private readonly CaService _ca;
        private readonly ILogger<DeviceGatewayService> _log;

        public DeviceGatewayService(ApplicationDbContext db, CaService ca, ILogger<DeviceGatewayService> log)
        {
            _db = db;
            _ca = ca;
            _log = log;
        }

        public override async Task<RegisterDeviceReply> RegisterDevice(RegisterDeviceRequest request, ServerCallContext context)
        {
            var worker = await AuthenticateWorkerAsync(context);
            var ct = context.CancellationToken;

            var name = request.DeviceName?.Trim() ?? string.Empty;
            if (name.Length is < 1 or > 100)
                throw new RpcException(new Status(StatusCode.InvalidArgument, "DeviceName must be 1-100 characters"));
            if (string.IsNullOrWhiteSpace(request.CsrPem) || request.CsrPem.Length > 4096)
                throw new RpcException(new Status(StatusCode.InvalidArgument, "Invalid CSR"));

            var pending = await _db.Devices.CountAsync(x => x.Status == DeviceStatus.Pending, ct);
            if (pending >= MaxPendingDevices)
                throw new RpcException(new Status(StatusCode.ResourceExhausted, "Too many pending requests"));

            CertificateRequest csr;
            try
            {
                csr = CertificateRequest.LoadSigningRequestPem(
                    request.CsrPem, HashAlgorithmName.SHA256, CertificateRequestLoadOptions.Default);
            }
            catch (CryptographicException)
            {
                throw new RpcException(new Status(StatusCode.InvalidArgument, "Invalid CSR"));
            }

            // Same calculation as on the device: SHA-256 over the public key, first 8 hex chars.
            var fingerprint = Convert.ToHexString(
                SHA256.HashData(csr.PublicKey.ExportSubjectPublicKeyInfo()))[..FingerprintLength];

            if (!string.IsNullOrWhiteSpace(request.Fingerprint) &&
                !string.Equals(request.Fingerprint.Trim(), fingerprint, StringComparison.OrdinalIgnoreCase))
            {
                _log.LogWarning("Device {DeviceName} sent fingerprint {Sent}, CSR has {Actual}",
                    name, request.Fingerprint, fingerprint);
                throw new RpcException(new Status(StatusCode.InvalidArgument, "Fingerprint does not match CSR"));
            }

            var requestId = Guid.NewGuid();
            var pollSecret = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
            var now = DateTime.UtcNow;

            var device = new Devices
            {
                DeviceName = name,
                DeviceOS = Truncate($"{request.OsName} {request.OsVersion}", 100) ?? string.Empty,
                Status = DeviceStatus.Pending,
                RequestId = requestId,
                Hostname = Truncate(request.Hostname, 255),
                DeviceIp = Truncate(request.DeviceIp, 45),
                KernelVersion = Truncate(request.KernelVersion, 200),
                AgentVersion = Truncate(request.AgentVersion, 50),
                Fingerprint = fingerprint,
                CsrPem = request.CsrPem,
                PollSecretHash = SHA256.HashData(Encoding.UTF8.GetBytes(pollSecret)),
                WorkerId = worker.Id,
                CreatedAt = now,
                ExpiresAt = now.Add(RequestLifetime)
            };

            _db.Devices.Add(device);
            await _db.SaveChangesAsync(ct);

            _log.LogInformation("Device registration {RequestId} ({DeviceName}, fingerprint {Fingerprint}) via worker {WorkerId}",
                requestId, name, fingerprint, worker.Id);

            return new RegisterDeviceReply { RequestId = requestId.ToString(), PollSecret = pollSecret };
        }

        public override async Task<GetDeviceRequestReply> GetDeviceRequest(GetDeviceRequestRequest request, ServerCallContext context)
        {
            await AuthenticateWorkerAsync(context);
            var ct = context.CancellationToken;

            if (!Guid.TryParse(request.RequestId, out var requestId) ||
                string.IsNullOrWhiteSpace(request.PollSecret) || request.PollSecret.Length > 128)
                throw new RpcException(new Status(StatusCode.NotFound, "Unknown request"));

            var device = await _db.Devices.FirstOrDefaultAsync(x => x.RequestId == requestId, ct);

            var provided = SHA256.HashData(Encoding.UTF8.GetBytes(request.PollSecret));
            var expected = device?.PollSecretHash is { Length: 32 } h ? h : new byte[32];
            var valid = CryptographicOperations.FixedTimeEquals(provided, expected);

            // Same answer for unknown request and wrong secret.
            if (device is null || !valid)
                throw new RpcException(new Status(StatusCode.NotFound, "Unknown request"));

            if (device.Status == DeviceStatus.Pending && device.ExpiresAt < DateTime.UtcNow)
            {
                device.Status = DeviceStatus.Expired;
                await SaveAsync(ct);
            }

            var reply = new GetDeviceRequestReply { Status = device.Status.ToString() };

            switch (device.Status)
            {
                case DeviceStatus.Approved or DeviceStatus.Registered:
                    if (string.IsNullOrEmpty(device.CertPem))
                        throw new RpcException(new Status(StatusCode.Internal, "Approved, but certificate missing"));
                    reply.DeviceId = device.Id.ToString(CultureInfo.InvariantCulture);
                    reply.CertificatePem = device.CertPem;
                    reply.CaCertificatePem = await _ca.GetActiveCaPemAsync();
                    break;
                case DeviceStatus.Rejected:
                    reply.Message = device.RejectReason ?? string.Empty;
                    break;
            }

            return reply;
        }

        public override async Task<DeviceHelloReply> DeviceHello(DeviceHelloRequest request, ServerCallContext context)
        {
            var worker = await AuthenticateWorkerAsync(context);
            var ct = context.CancellationToken;

            var device = await ResolveDeviceAsync(request.DeviceId, request.CertThumbprint, worker, ct);

            var now = DateTime.UtcNow;
            switch (device.Status)
            {
                case DeviceStatus.Approved:
                    device.Status = DeviceStatus.Registered;
                    device.RegisteredAt = now;
                    _log.LogInformation("Device {DeviceId} ({DeviceName}) registered via worker {WorkerId}",
                        device.Id, device.DeviceName, worker.Id);
                    break;
                case DeviceStatus.Registered:
                    break;
                default:
                    _log.LogWarning("Device {DeviceId} tried hello with status {Status}", device.Id, device.Status);
                    throw new RpcException(new Status(StatusCode.PermissionDenied, $"Device is {device.Status}"));
            }

            device.LastConnection = now;
            device.WorkerId = worker.Id;
            if (!string.IsNullOrWhiteSpace(request.DeviceIp)) device.DeviceIp = Truncate(request.DeviceIp, 45);
            if (!string.IsNullOrWhiteSpace(request.AgentVersion)) device.AgentVersion = Truncate(request.AgentVersion, 50);

            if (request.Status is { } s)
            {
                if (!string.IsNullOrWhiteSpace(s.Hostname)) device.Hostname = Truncate(s.Hostname, 255);
                var os = $"{s.OsName} {s.OsVersion}".Trim();
                if (os.Length > 0) device.DeviceOS = Truncate(os, 100)!;
                if (!string.IsNullOrWhiteSpace(s.KernelVersion)) device.KernelVersion = Truncate(s.KernelVersion, 200);
                device.UptimeSeconds = ToLong(s.UptimeSeconds);
                device.CpuUsagePercent = s.CpuUsagePercent;
                device.MemoryTotalBytes = ToLong(s.MemoryTotalBytes);
                device.MemoryUsedBytes = ToLong(s.MemoryUsedBytes);

                await SyncDisplaysAsync(device, s.Displays, now, ct);
            }

            await SaveAsync(ct);

            return new DeviceHelloReply { Accepted = true, Status = device.Status.ToString() };
        }

        public override async Task<RenewDeviceCertificateReply> RenewDeviceCertificate(
            RenewDeviceCertificateRequest request, ServerCallContext context)
        {
            var worker = await AuthenticateWorkerAsync(context);
            var ct = context.CancellationToken;

            var device = await ResolveDeviceAsync(request.DeviceId, request.CertThumbprint, worker, ct);
            if (device.Status is not (DeviceStatus.Approved or DeviceStatus.Registered))
                throw new RpcException(new Status(StatusCode.PermissionDenied, $"Device is {device.Status}"));

            var publicKey = CertificateRenewal.LoadCsrPublicKey(request.CsrPem);
            using var cert = await IssueDeviceCertificateAsync(_ca, device.Id, publicKey);

            // The certificate the device is using right now stays valid until the new one is used.
            // A parallel status report of the same device changes the row version: reload and retry.
            for (var attempt = 1; ; attempt++)
            {
                device.PreviousCertThumbprint = request.CertThumbprint;
                ApplyCertificate(device, cert);
                try
                {
                    await _db.SaveChangesAsync(ct);
                    break;
                }
                catch (DbUpdateConcurrencyException) when (attempt < 3)
                {
                    await _db.Entry(device).ReloadAsync(ct);
                }
                catch (DbUpdateConcurrencyException)
                {
                    throw new RpcException(new Status(StatusCode.Aborted, "Device was changed concurrently, retry"));
                }
            }

            _log.LogInformation("Device {DeviceId} ({DeviceName}) renewed its certificate via worker {WorkerId}, valid until {NotAfter}",
                device.Id, device.DeviceName, worker.Id, device.CertNotAfter);

            return new RenewDeviceCertificateReply
            {
                CertificatePem = device.CertPem,
                CaCertificatePem = await _ca.GetActiveCaPemAsync()
            };
        }

        /// <summary>Signs a device certificate: CN=device-{id}, client authentication only.</summary>
        public static Task<X509Certificate2> IssueDeviceCertificateAsync(CaService ca, int deviceId, PublicKey publicKey) =>
            ca.SignLeafAsync(publicKey, $"O=Paneo, OU=Device, CN={DeviceCnPrefix}{deviceId}",
                CaService.ClientAuthOid, CaService.DeviceCertValidity);

        public static void ApplyCertificate(Devices device, X509Certificate2 cert)
        {
            device.CertPem = cert.ExportCertificatePem();
            device.CertThumbprint = cert.Thumbprint;
            device.CertSerial = cert.SerialNumber;
            device.CertNotAfter = cert.NotAfter.ToUniversalTime();
        }

        /// <summary>Device by ID whose current (or, right after a renewal, previous) certificate was presented.</summary>
        private async Task<Devices> ResolveDeviceAsync(int deviceId, string thumbprint, Worker worker, CancellationToken ct)
        {
            var device = await _db.Devices.FirstOrDefaultAsync(x => x.Id == deviceId, ct);

            if (device is null || string.IsNullOrEmpty(thumbprint) ||
                !WorkerCertificateAuth.ThumbprintMatches(device.CertThumbprint, device.PreviousCertThumbprint, thumbprint, out var usesCurrent))
            {
                _log.LogWarning("Device call for {DeviceId} with unknown certificate {Thumbprint} via worker {WorkerId}",
                    deviceId, thumbprint, worker.Id);
                throw new RpcException(new Status(StatusCode.PermissionDenied, "Unknown certificate"));
            }

            if (usesCurrent && device.PreviousCertThumbprint is not null)
            {
                device.PreviousCertThumbprint = null;
                _log.LogInformation("Device {DeviceId} switched to its renewed certificate", device.Id);
            }

            return device;
        }

        public override async Task<IssueDeviceServerCertificateReply> IssueDeviceServerCertificate(
            IssueDeviceServerCertificateRequest request, ServerCallContext context)
        {
            var worker = await AuthenticateWorkerAsync(context);

            var names = request.HostNames.Select(x => x.Trim()).Where(x => x.Length > 0)
                .Distinct(StringComparer.OrdinalIgnoreCase).ToList();
            if (names.Count is < 1 or > 10 ||
                names.Any(n => n.Length > 253 || Uri.CheckHostName(n) == UriHostNameType.Unknown))
                throw new RpcException(new Status(StatusCode.InvalidArgument, "1-10 valid host names required"));

            if (string.IsNullOrWhiteSpace(request.CsrPem) || request.CsrPem.Length > 4096)
                throw new RpcException(new Status(StatusCode.InvalidArgument, "Invalid CSR"));

            CertificateRequest csr;
            try
            {
                csr = CertificateRequest.LoadSigningRequestPem(
                    request.CsrPem, HashAlgorithmName.SHA256, CertificateRequestLoadOptions.Default);
            }
            catch (CryptographicException)
            {
                throw new RpcException(new Status(StatusCode.InvalidArgument, "Invalid CSR"));
            }

            using var cert = await _ca.SignLeafAsync(
                csr.PublicKey, $"O=Paneo, CN=worker-{worker.Id}-devices",
                CaService.ServerAuthOid, ServerCertValidity, names);

            _log.LogInformation("Issued device server certificate for worker {WorkerId} ({Names}), valid until {NotAfter}",
                worker.Id, string.Join(", ", names), cert.NotAfter);

            return new IssueDeviceServerCertificateReply
            {
                CertificatePem = cert.ExportCertificatePem(),
                CaCertificatePem = await _ca.GetActiveCaPemAsync()
            };
        }

        /// <summary>
        /// Replaces the stored displays with the reported ones, matched by connector, so an
        /// unchanged setup causes no writes and ConnectedAt keeps the time it was plugged in.
        /// </summary>
        private async Task SyncDisplaysAsync(Devices device, IEnumerable<DisplayInfo> reported, DateTime now, CancellationToken ct)
        {
            await _db.Entry(device).Collection(d => d.Displays).LoadAsync(ct);

            var incoming = reported
                .Where(d => !string.IsNullOrWhiteSpace(d.Connector))
                .GroupBy(d => d.Connector.Trim(), StringComparer.Ordinal)
                .Select(g => g.First())
                .Take(16)
                .ToDictionary(d => Truncate(d.Connector, 64)!, StringComparer.Ordinal);

            foreach (var stored in device.Displays.ToList())
            {
                if (!incoming.ContainsKey(stored.Connector))
                {
                    _log.LogInformation("Device {DeviceId}: display on {Connector} disconnected", device.Id, stored.Connector);
                    device.Displays.Remove(stored);
                }
            }

            foreach (var (connector, d) in incoming)
            {
                var display = device.Displays.FirstOrDefault(x => x.Connector == connector);
                if (display is null)
                {
                    display = new DeviceDisplay { Connector = connector, ConnectedAt = now };
                    device.Displays.Add(display);
                    _log.LogInformation("Device {DeviceId}: display {Name} {W}x{H} ({Diagonal}\") connected on {Connector}",
                        device.Id, d.Name, d.WidthPx, d.HeightPx, d.DiagonalInches, connector);
                }

                display.Name = Truncate(d.Name, 64);
                display.Manufacturer = Truncate(d.Manufacturer, 8);
                display.WidthPx = ToInt(d.WidthPx);
                display.HeightPx = ToInt(d.HeightPx);
                display.WidthMm = ToInt(d.WidthMm);
                display.HeightMm = ToInt(d.HeightMm);
                display.DiagonalInches = float.IsFinite(d.DiagonalInches) ? Math.Clamp(d.DiagonalInches, 0, 1000) : 0;
            }
        }

        private async Task<Worker> AuthenticateWorkerAsync(ServerCallContext context)
        {
            var worker = await WorkerCertificateAuth.ResolveWorkerAsync(
                _db, context.GetHttpContext().Connection.ClientCertificate, _log, context.CancellationToken);

            if (worker.Status != WorkerStatus.Registered)
                throw new RpcException(new Status(StatusCode.PermissionDenied, $"Worker is {worker.Status}"));

            return worker;
        }

        private async Task SaveAsync(CancellationToken ct)
        {
            try
            {
                await _db.SaveChangesAsync(ct);
            }
            catch (DbUpdateConcurrencyException)
            {
                throw new RpcException(new Status(StatusCode.Aborted, "Device was changed concurrently, retry"));
            }
        }

        private static string? Truncate(string? value, int max)
        {
            if (string.IsNullOrWhiteSpace(value)) return null;
            value = value.Trim();
            return value.Length <= max ? value : value[..max];
        }

        private static long ToLong(ulong value) => value > long.MaxValue ? long.MaxValue : (long)value;
        private static int ToInt(uint value) => value > 100_000 ? 0 : (int)value;
    }
}
