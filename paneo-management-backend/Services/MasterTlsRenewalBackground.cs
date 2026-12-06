using System.Security.Cryptography.X509Certificates;

namespace paneo_management_backend.Services
{
    /// <summary>
    /// Renews the TLS server certificate of the worker gRPC port while the master is running
    /// (it is issued at startup from the active CA). Kestrel picks the new certificate up for new
    /// connections via ServerCertificateSelector. Also warns when the CA itself is about to expire:
    /// a CA rotation needs new certificates for every worker and device and is not automatic.
    /// </summary>
    public sealed class MasterTlsRenewalBackground : BackgroundService
    {
        private static readonly TimeSpan CheckInterval = TimeSpan.FromHours(6);
        private static readonly TimeSpan RetryInterval = TimeSpan.FromMinutes(5);
        private static readonly TimeSpan CaWarnBefore = TimeSpan.FromDays(60);

        private readonly WorkerTlsCertificates _tls;
        private readonly IServiceScopeFactory _scopes;
        private readonly IConfiguration _configuration;
        private readonly ILogger<MasterTlsRenewalBackground> _log;

        public MasterTlsRenewalBackground(WorkerTlsCertificates tls, IServiceScopeFactory scopes,
            IConfiguration configuration, ILogger<MasterTlsRenewalBackground> log)
        {
            _tls = tls;
            _scopes = scopes;
            _configuration = configuration;
            _log = log;
        }

        protected override async Task ExecuteAsync(CancellationToken ct)
        {
            while (!ct.IsCancellationRequested)
            {
                var delay = CheckInterval;
                try
                {
                    WarnIfCaExpires(_tls.CaCertificate);

                    if (_tls.ServerCertificate is { } current && CaService.RenewalDue(current))
                    {
                        using var scope = _scopes.CreateScope();
                        var ca = scope.ServiceProvider.GetRequiredService<CaService>();
                        var hostNames = _configuration.GetSection("Grpc:HostNames").Get<string[]>()
                                        ?? new[] { "localhost", Environment.MachineName };

                        await ca.InitializeWorkerTlsAsync(_tls, hostNames);
                        _log.LogInformation("gRPC server certificate renewed (was valid until {Old}, now until {New})",
                            current.NotAfter, _tls.ServerCertificate.NotAfter);
                    }
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    _log.LogError(ex, "Renewing the gRPC server certificate failed, retrying in {Minutes} min",
                        RetryInterval.TotalMinutes);
                    delay = RetryInterval;
                }

                await Task.Delay(delay, ct);
            }
        }

        private void WarnIfCaExpires(X509Certificate2? ca)
        {
            if (ca is null) return;
            var left = ca.NotAfter.ToUniversalTime() - DateTime.UtcNow;
            if (left < CaWarnBefore)
                _log.LogWarning("The Paneo CA ({Subject}) expires on {NotAfter} ({Days} days). " +
                                "Worker and device certificates cannot be renewed beyond that date.",
                    ca.Subject, ca.NotAfter, (int)left.TotalDays);
        }
    }
}
