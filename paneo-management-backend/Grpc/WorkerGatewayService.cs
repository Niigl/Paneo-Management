using System.Globalization;
using System.Security.Cryptography.X509Certificates;
using Google.Protobuf.WellKnownTypes;
using Grpc.Core;
using Microsoft.EntityFrameworkCore;
using paneo_management_backend.DB;
using paneo_management_backend.Model;

namespace paneo_management_backend.Grpc
{
    /// <summary>
    /// mTLS gRPC endpoint for workers. Kestrel already verified that the client certificate chains
    /// to the active Paneo CA (see WorkerTlsCertificates); here we bind it to the worker row.
    /// </summary>
    public sealed class WorkerGatewayService : WorkerGateway.WorkerGatewayBase
    {
        private readonly ApplicationDbContext _db;
        private readonly ILogger<WorkerGatewayService> _log;

        public WorkerGatewayService(ApplicationDbContext db, ILogger<WorkerGatewayService> log)
        {
            _db = db;
            _log = log;
        }

        public override async Task<WorkerHelloReply> Hello(WorkerHelloRequest request, ServerCallContext context)
        {
            var http = context.GetHttpContext();
            var worker = await ResolveWorkerAsync(http.Connection.ClientCertificate, context.CancellationToken);

            var now = DateTime.UtcNow;

            switch (worker.Status)
            {
                case WorkerStatus.Approved:
                    worker.Status = WorkerStatus.Registered;
                    worker.RegisteredAt = now;
                    _log.LogInformation("Worker {WorkerId} ({WorkerName}) registered via gRPC", worker.Id, worker.WorkerName);
                    break;
                case WorkerStatus.Registered:
                    break;
                default:
                    _log.LogWarning("Worker {WorkerId} tried gRPC Hello with status {Status}", worker.Id, worker.Status);
                    throw new RpcException(new Status(StatusCode.PermissionDenied, $"Worker is {worker.Status}"));
            }

            if (!string.IsNullOrWhiteSpace(request.WorkerName) &&
                !string.Equals(request.WorkerName.Trim(), worker.WorkerName, StringComparison.Ordinal))
            {
                _log.LogWarning("Worker {WorkerId} reports name {Reported}, registered as {Stored}",
                    worker.Id, request.WorkerName, worker.WorkerName);
            }

            worker.LastConnection = now;
            var ip = http.Connection.RemoteIpAddress?.ToString();
            if (!string.IsNullOrEmpty(ip)) worker.WorkerIp = ip;

            try
            {
                await _db.SaveChangesAsync(context.CancellationToken);
            }
            catch (DbUpdateConcurrencyException)
            {
                throw new RpcException(new Status(StatusCode.Aborted, "Worker was changed concurrently, retry"));
            }

            return new WorkerHelloReply
            {
                WorkerId = worker.Id,
                Status = worker.Status.ToString(),
                RegisteredAt = worker.RegisteredAt is { } r ? Timestamp.FromDateTime(DateTime.SpecifyKind(r, DateTimeKind.Utc)) : null,
                ServerTime = Timestamp.FromDateTime(now)
            };
        }

        /// <summary>Worker ID comes from the certificate CN; the thumbprint must match the issued cert.</summary>
        private async Task<Worker> ResolveWorkerAsync(X509Certificate2? cert, CancellationToken ct)
        {
            if (cert is null)
                throw new RpcException(new Status(StatusCode.Unauthenticated, "Client certificate required"));

            var cn = cert.GetNameInfo(X509NameType.SimpleName, forIssuer: false);
            if (!int.TryParse(cn, NumberStyles.None, CultureInfo.InvariantCulture, out var workerId))
                throw new RpcException(new Status(StatusCode.Unauthenticated, "Invalid certificate subject"));

            var worker = await _db.Workers.SingleOrDefaultAsync(x => x.Id == workerId, ct);

            // Same answer for "unknown worker" and "wrong cert" so nothing can be probed.
            if (worker is null || string.IsNullOrEmpty(worker.CertThumbprint) ||
                !string.Equals(worker.CertThumbprint, cert.Thumbprint, StringComparison.OrdinalIgnoreCase))
            {
                _log.LogWarning("gRPC Hello with unknown certificate {Thumbprint} (CN={Cn})", cert.Thumbprint, cn);
                throw new RpcException(new Status(StatusCode.PermissionDenied, "Unknown certificate"));
            }

            return worker;
        }
    }
}
