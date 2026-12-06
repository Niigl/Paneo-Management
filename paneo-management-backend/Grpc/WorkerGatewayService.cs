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
            var worker = await WorkerCertificateAuth.ResolveWorkerAsync(
                _db, http.Connection.ClientCertificate, _log, context.CancellationToken);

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
    }
}
