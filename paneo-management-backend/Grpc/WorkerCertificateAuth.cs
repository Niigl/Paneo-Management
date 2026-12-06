using System.Globalization;
using System.Security.Cryptography.X509Certificates;
using Grpc.Core;
using Microsoft.EntityFrameworkCore;
using paneo_management_backend.DB;
using paneo_management_backend.Model;

namespace paneo_management_backend.Grpc
{
    /// <summary>
    /// Binds the mTLS client certificate of a gRPC call to a worker row. Kestrel already verified
    /// that the certificate chains to the active Paneo CA (see WorkerTlsCertificates).
    /// </summary>
    public static class WorkerCertificateAuth
    {
        /// <summary>Worker ID comes from the certificate CN; the thumbprint must match the issued cert.</summary>
        public static async Task<Worker> ResolveWorkerAsync(
            ApplicationDbContext db, X509Certificate2? cert, ILogger log, CancellationToken ct)
        {
            if (cert is null)
                throw new RpcException(new Status(StatusCode.Unauthenticated, "Client certificate required"));

            var cn = cert.GetNameInfo(X509NameType.SimpleName, forIssuer: false);
            if (!int.TryParse(cn, NumberStyles.None, CultureInfo.InvariantCulture, out var workerId))
                throw new RpcException(new Status(StatusCode.Unauthenticated, "Invalid certificate subject"));

            var worker = await db.Workers.SingleOrDefaultAsync(x => x.Id == workerId, ct);

            // Same answer for "unknown worker" and "wrong cert" so nothing can be probed.
            if (worker is null || !ThumbprintMatches(worker.CertThumbprint, worker.PreviousCertThumbprint, cert.Thumbprint, out var usesCurrent))
            {
                log.LogWarning("gRPC call with unknown certificate {Thumbprint} (CN={Cn})", cert.Thumbprint, cn);
                throw new RpcException(new Status(StatusCode.PermissionDenied, "Unknown certificate"));
            }

            // First call with the renewed certificate: the old one is not needed anymore.
            if (usesCurrent && worker.PreviousCertThumbprint is not null)
            {
                worker.PreviousCertThumbprint = null;
                await db.SaveChangesAsync(ct);
                log.LogInformation("Worker {WorkerId} switched to its renewed certificate", worker.Id);
            }

            return worker;
        }

        /// <summary>Accepts the current certificate and, after a renewal, the previous one.</summary>
        public static bool ThumbprintMatches(string? current, string? previous, string presented, out bool usesCurrent)
        {
            usesCurrent = !string.IsNullOrEmpty(current) &&
                          string.Equals(current, presented, StringComparison.OrdinalIgnoreCase);
            var usesPrevious = !string.IsNullOrEmpty(previous) &&
                               string.Equals(previous, presented, StringComparison.OrdinalIgnoreCase);
            return usesCurrent || usesPrevious;
        }
    }
}
