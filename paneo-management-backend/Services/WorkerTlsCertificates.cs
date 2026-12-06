using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;

namespace paneo_management_backend.Services
{
    /// <summary>
    /// Holds the material for the worker mTLS endpoint: the public CA certificate (trust anchor
    /// for worker client certificates) and the server certificate the gRPC port presents.
    /// Filled once at startup by <see cref="CaService.InitializeWorkerTlsAsync"/>.
    /// </summary>
    public sealed class WorkerTlsCertificates
    {
        private static readonly Oid ClientAuthOid = new("1.3.6.1.5.5.7.3.2");

        private X509Certificate2? _ca;
        private X509Certificate2? _server;

        public X509Certificate2 ServerCertificate =>
            _server ?? throw new InvalidOperationException("Worker TLS certificates are not initialized");

        /// <summary>Public CA certificate (trust anchor), null until initialized.</summary>
        public X509Certificate2? CaCertificate => _ca;

        public void Set(X509Certificate2 caPublicOnly, X509Certificate2 serverCertificate)
        {
            _ca = caPublicOnly;
            _server = serverCertificate;
        }

        /// <summary>Accepts only certificates issued by the active Paneo CA for client authentication.</summary>
        public bool ValidateClientCertificate(X509Certificate2 cert)
        {
            var ca = _ca;
            if (ca is null) return false;

            using var chain = new X509Chain();
            chain.ChainPolicy.TrustMode = X509ChainTrustMode.CustomRootTrust;
            chain.ChainPolicy.CustomTrustStore.Add(ca);
            chain.ChainPolicy.RevocationMode = X509RevocationMode.NoCheck; // revocation = DB thumbprint/status check
            chain.ChainPolicy.ApplicationPolicy.Add(ClientAuthOid);
            chain.ChainPolicy.VerificationFlags = X509VerificationFlags.NoFlag;

            if (!chain.Build(cert)) return false;

            var root = chain.ChainElements[^1].Certificate;
            return CryptographicOperations.FixedTimeEquals(root.RawData, ca.RawData);
        }
    }
}
