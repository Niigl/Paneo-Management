using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using Amazon.S3;
using Amazon.S3.Model;
using Google.Protobuf;
using Grpc.Core;
using Paneo.Content.V1;
using Paneo.Session.V1;
using Microsoft.EntityFrameworkCore;
using paneo_management_backend.DB;
using paneo_management_backend.Model;
using paneo_management_backend.Services;
// The generated gRPC messages have types with the same names as these entities.
using DeviceStatus = paneo_management_backend.Model.DeviceStatus;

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
        /// <summary>How far ahead recurring schedules are resolved, i.e. how long a device can run offline.</summary>
        private static readonly TimeSpan PlanHorizon = TimeSpan.FromDays(31);
        private const int FileChunkSize = 64 * 1024;

        private readonly ApplicationDbContext _db;
        private readonly CaService _ca;
        private readonly ILogger<DeviceGatewayService> _log;

        private readonly IAmazonS3 _s3;
        private readonly string _bucket;

        private readonly DeviceSessions _sessions;
        private readonly IHostApplicationLifetime _lifetime;

        public DeviceGatewayService(ApplicationDbContext db, CaService ca, IAmazonS3 s3, IConfiguration configuration,
            ILogger<DeviceGatewayService> log, DeviceSessions sessions, IHostApplicationLifetime lifetime)
        {
            _sessions = sessions;
            _lifetime = lifetime;
            _s3 = s3;
            _bucket = configuration["S3:BucketName"]
                      ?? throw new InvalidOperationException("S3:BucketName fehlt!");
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

        public override async Task<SchedulePlan> GetDeviceSchedule(GetDeviceScheduleRequest request, ServerCallContext context)
        {
            var ct = context.CancellationToken;
            var device = await ResolveActiveDeviceAsync(request.DeviceId, request.CertThumbprint, context);

            var schedules = await _db.Schedules
                .AsNoTracking()
                .Where(s => s.Devices.Any(d => d.Id == device.Id))
                .Include(s => s.Recurring)
                .Include(s => s.Zones)
                    .ThenInclude(z => z.Items)
                .AsSplitQuery()
                .ToListAsync(ct);

            var now = DateTime.UtcNow;
            // Up to a whole day, so the plan (and its revision) does not change with every call.
            var timeline = ScheduleTimeline.Build(schedules, now, now.Date.Add(PlanHorizon));

            var used = timeline.Select(t => t.ScheduleId).ToHashSet();
            var keys = schedules.Where(s => used.Contains(s.Id))
                .SelectMany(s => s.Zones)
                .SelectMany(z => z.Items)
                .Select(i => i.FileKey)
                .Distinct(StringComparer.Ordinal)
                .Order(StringComparer.Ordinal);

            var files = new List<ContentFile>();
            foreach (var key in keys)
            {
                try
                {
                    var meta = await _s3.GetObjectMetadataAsync(_bucket, key, ct);
                    files.Add(new ContentFile { Key = key, Version = meta.ETag.Trim('"'), Size = meta.ContentLength });
                }
                catch (AmazonS3Exception ex) when (ex.StatusCode == HttpStatusCode.NotFound)
                {
                    // The device skips items without a file entry.
                    _log.LogWarning("Device {DeviceId}: scheduled file {Key} is missing in the storage", device.Id, key);
                }
            }

            var plan = SchedulePlanBuilder.Build(schedules, timeline, files);
            return plan.Revision == request.KnownRevision
                ? new SchedulePlan { Revision = plan.Revision, Unchanged = true }
                : plan;
        }

        public override async Task DownloadDeviceFile(
            DownloadDeviceFileRequest request, IServerStreamWriter<FileChunk> responseStream, ServerCallContext context)
        {
            var ct = context.CancellationToken;
            var device = await ResolveActiveDeviceAsync(request.DeviceId, request.CertThumbprint, context);

            var key = request.FileKey;
            var assigned = await _db.ScheduleZoneItems.AnyAsync(
                i => i.FileKey == key && i.Zone!.Schedule!.Devices.Any(d => d.Id == device.Id), ct);
            if (!assigned)
                throw new RpcException(new Status(StatusCode.PermissionDenied, "File is not assigned to this device"));

            GetObjectResponse obj;
            try
            {
                obj = await _s3.GetObjectAsync(new GetObjectRequest { BucketName = _bucket, Key = key }, ct);
            }
            catch (AmazonS3Exception ex) when (ex.StatusCode == HttpStatusCode.NotFound)
            {
                throw new RpcException(new Status(StatusCode.NotFound, "File not found"));
            }

            using (obj)
            {
                var version = obj.ETag.Trim('"');
                var notModified = version == request.CachedVersion;
                await responseStream.WriteAsync(
                    new FileChunk { Version = version, TotalSize = obj.ContentLength, NotModified = notModified }, ct);
                if (notModified) return;

                var buffer = new byte[FileChunkSize];
                int read;
                while ((read = await obj.ResponseStream.ReadAsync(buffer, ct)) > 0)
                    await responseStream.WriteAsync(new FileChunk { Data = ByteString.CopyFrom(buffer, 0, read) }, ct);
            }
        }

        public override async Task ListenSessions(
            ListenSessionsRequest request, IServerStreamWriter<SessionRequest> responseStream, ServerCallContext context)
        {
            var worker = await AuthenticateWorkerAsync(context);
            using var stop = CancellationTokenSource.CreateLinkedTokenSource(
                context.CancellationToken, _lifetime.ApplicationStopping);
            var channel = _sessions.Listen(worker.Id);
            try
            {
                await foreach (var session in channel.Reader.ReadAllAsync(stop.Token))
                    await responseStream.WriteAsync(session, stop.Token);
            }
            catch (OperationCanceledException)
            {
                // Worker disconnected or the management stops.
            }
            finally
            {
                _sessions.Remove(worker.Id, channel);
            }
        }

        public override async Task RelaySession(
            IAsyncStreamReader<SessionFrame> requestStream, IServerStreamWriter<SessionFrame> responseStream,
            ServerCallContext context)
        {
            var worker = await AuthenticateWorkerAsync(context);
            var ct = context.CancellationToken;

            var session = await requestStream.MoveNext(ct)
                ? _sessions.Find(requestStream.Current.SessionId, worker.Id)
                : null;
            var relay = new SessionRelay(requestStream, responseStream, requestStream.Current?.CertThumbprint ?? "");
            if (session is null || !session.Relay.TrySetResult(relay))
                throw new RpcException(new Status(StatusCode.NotFound, "Unknown session"));

            // The browser side (DeviceSessionController) moves the frames.
            await relay.Done.Task;
        }

        /// <summary>Worker + device certificate check for calls on behalf of an approved device.</summary>
        private async Task<Devices> ResolveActiveDeviceAsync(int deviceId, string thumbprint, ServerCallContext context)
        {
            var worker = await AuthenticateWorkerAsync(context);
            var device = await ResolveDeviceAsync(deviceId, thumbprint, worker, context.CancellationToken);
            if (device.Status is not (DeviceStatus.Approved or DeviceStatus.Registered))
                throw new RpcException(new Status(StatusCode.PermissionDenied, $"Device is {device.Status}"));
            return device;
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
