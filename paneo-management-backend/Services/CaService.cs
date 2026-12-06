using System.Net;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using paneo_management_backend.DB;
using paneo_management_backend.Model;

namespace paneo_management_backend.Services
{
    public class CaService
    {
        private readonly ApplicationDbContext _db;
        private readonly IDataProtector _protector;
        private readonly IConfiguration _configuration;

        public CaService(ApplicationDbContext db, IDataProtectionProvider provider, IConfiguration config)
        {
            _db = db;
            _protector = provider.CreateProtector("CaPrivateKey");
            _configuration = config;
        }

        public async Task ImportCaAsync(string folder)
        {
            var certPem = await File.ReadAllTextAsync(Path.Combine(folder, _configuration["CA:CertPemFileName"]!));
            var keyPem = await File.ReadAllTextAsync(Path.Combine(folder, _configuration["CA:CertKeyFileName"]!));

            using var ca = X509Certificate2.CreateFromPem(certPem, keyPem);

            var bc = ca.Extensions.OfType<X509BasicConstraintsExtension>().FirstOrDefault();
            if (bc is null || !bc.CertificateAuthority)
                throw new InvalidOperationException("Das Zertifikat ist keine CA (BasicConstraints CA=true fehlt).");

            if (ca.NotAfter.ToUniversalTime() < DateTime.UtcNow.AddDays(30))
                throw new InvalidOperationException("CA ist abgelaufen oder läuft in weniger als 30 Tagen ab.");

            foreach (var old in _db.CaCertificates.Where(x => x.IsActive))
                old.IsActive = false;

            _db.CaCertificates.Add(new CaCertificate
            {
                CertPem = certPem,
                EncryptedKey = _protector.Protect(Encoding.UTF8.GetBytes(keyPem)),
                NotAfter = ca.NotAfter.ToUniversalTime(),
                IsActive = true
            });

            await _db.SaveChangesAsync();

        }

        public async Task<X509Certificate2> LoadCaActiveAsync()
        {
            var row = await _db.CaCertificates.SingleAsync(x => x.IsActive);
            var keyPem = Encoding.UTF8.GetString(_protector.Unprotect(row.EncryptedKey));
            return X509Certificate2.CreateFromPem(row.CertPem, keyPem);
        }

        public static readonly TimeSpan WorkerCertValidity = TimeSpan.FromDays(30);
        public static readonly TimeSpan DeviceCertValidity = TimeSpan.FromDays(365);
        public static readonly TimeSpan ServerCertValidity = TimeSpan.FromDays(365);

        /// <summary>Certificates are renewed once two thirds of their lifetime have passed.</summary>
        public static bool RenewalDue(X509Certificate2 cert, DateTime? nowUtc = null)
        {
            var now = nowUtc ?? DateTime.UtcNow;
            var notBefore = cert.NotBefore.ToUniversalTime();
            var notAfter = cert.NotAfter.ToUniversalTime();
            return now >= notBefore + (notAfter - notBefore) * (2.0 / 3.0);
        }

        public static readonly Oid ClientAuthOid = new("1.3.6.1.5.5.7.3.2");
        public static readonly Oid ServerAuthOid = new("1.3.6.1.5.5.7.3.1");

        /// <summary>
        /// Signs <paramref name="publicKey"/> (taken from a CSR, its subject/extensions are ignored)
        /// with the active CA. Returns the certificate without private key.
        /// </summary>
        public async Task<X509Certificate2> SignLeafAsync(
            PublicKey publicKey, string subject, Oid extendedKeyUsage, TimeSpan validity,
            IEnumerable<string>? subjectAltNames = null)
        {
            using var ca = await LoadCaActiveAsync();

            var req = new CertificateRequest(new X500DistinguishedName(subject), publicKey, HashAlgorithmName.SHA256);

            var names = subjectAltNames?.ToList();
            if (names is { Count: > 0 })
            {
                var san = new SubjectAlternativeNameBuilder();
                foreach (var name in names)
                {
                    if (IPAddress.TryParse(name, out var ip)) san.AddIpAddress(ip);
                    else san.AddDnsName(name);
                }
                req.CertificateExtensions.Add(san.Build(critical: false));
            }

            req.CertificateExtensions.Add(new X509BasicConstraintsExtension(false, false, 0, true));
            req.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.DigitalSignature, true));
            req.CertificateExtensions.Add(new X509EnhancedKeyUsageExtension(new OidCollection { extendedKeyUsage }, true));
            req.CertificateExtensions.Add(new X509SubjectKeyIdentifierExtension(req.PublicKey, false));
            req.CertificateExtensions.Add(X509AuthorityKeyIdentifierExtension.CreateFromCertificate(
                ca, includeKeyIdentifier: true, includeIssuerAndSerial: false));

            using var caEc = ca.GetECDsaPrivateKey();
            using var caRsa = caEc is null ? ca.GetRSAPrivateKey() : null;
            X509SignatureGenerator generator = caEc is not null
                ? X509SignatureGenerator.CreateForECDsa(caEc)
                : X509SignatureGenerator.CreateForRSA(
                    caRsa ?? throw new InvalidOperationException("CA hat keinen privaten Schlüssel"),
                    RSASignaturePadding.Pkcs1);

            var notBefore = DateTimeOffset.UtcNow.AddMinutes(-5);
            var notAfter = DateTimeOffset.UtcNow.Add(validity);
            if (notAfter > ca.NotAfter) notAfter = ca.NotAfter;

            return req.Create(ca.SubjectName, generator, notBefore, notAfter, RandomNumberGenerator.GetBytes(16));
        }

        public async Task<string> GetActiveCaPemAsync()
        {
            var row = await _db.CaCertificates.AsNoTracking().SingleAsync(x => x.IsActive);
            // Re-export so only the certificate (never anything else stored in the PEM) leaves the master.
            using var ca = X509Certificate2.CreateFromPem(row.CertPem);
            return ca.ExportCertificatePem();
        }

        /// <summary>
        /// Issues the TLS server certificate for the worker gRPC port from the active CA and stores it,
        /// together with the public CA certificate, in <paramref name="target"/>. The worker already
        /// trusts this CA (it receives ca.crt with its own certificate), so no extra server cert is needed.
        /// </summary>
        public async Task InitializeWorkerTlsAsync(WorkerTlsCertificates target, IEnumerable<string> hostNames)
        {
            using var ca = await LoadCaActiveAsync();

            var names = hostNames.Where(x => !string.IsNullOrWhiteSpace(x)).Select(x => x.Trim())
                .Distinct(StringComparer.OrdinalIgnoreCase).ToList();
            if (names.Count == 0)
                throw new InvalidOperationException("Grpc:HostNames is empty");

            using var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
            var req = new CertificateRequest(new X500DistinguishedName($"O=Paneo, CN={names[0]}"), key, HashAlgorithmName.SHA256);

            var san = new SubjectAlternativeNameBuilder();
            foreach (var name in names)
            {
                if (IPAddress.TryParse(name, out var ip)) san.AddIpAddress(ip);
                else san.AddDnsName(name);
            }

            req.CertificateExtensions.Add(san.Build(critical: false));
            req.CertificateExtensions.Add(new X509BasicConstraintsExtension(false, false, 0, true));
            req.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.DigitalSignature, true));
            req.CertificateExtensions.Add(new X509EnhancedKeyUsageExtension(
                new OidCollection { new Oid("1.3.6.1.5.5.7.3.1") }, true));
            req.CertificateExtensions.Add(new X509SubjectKeyIdentifierExtension(req.PublicKey, false));
            req.CertificateExtensions.Add(X509AuthorityKeyIdentifierExtension.CreateFromCertificate(
                ca, includeKeyIdentifier: true, includeIssuerAndSerial: false));

            using var caEc = ca.GetECDsaPrivateKey();
            using var caRsa = caEc is null ? ca.GetRSAPrivateKey() : null;
            X509SignatureGenerator generator = caEc is not null
                ? X509SignatureGenerator.CreateForECDsa(caEc)
                : X509SignatureGenerator.CreateForRSA(
                    caRsa ?? throw new InvalidOperationException("CA hat keinen privaten Schlüssel"),
                    RSASignaturePadding.Pkcs1);

            var notBefore = DateTimeOffset.UtcNow.AddMinutes(-5);
            var notAfter = DateTimeOffset.UtcNow.Add(ServerCertValidity);
            if (notAfter > ca.NotAfter) notAfter = ca.NotAfter;

            using var signed = req.Create(ca.SubjectName, generator, notBefore, notAfter,
                RandomNumberGenerator.GetBytes(16));
            using var withKey = signed.CopyWithPrivateKey(key);

            // Round-trip through PKCS#12: SslStream on Windows cannot use ephemeral keys directly.
            var server = X509CertificateLoader.LoadPkcs12(withKey.Export(X509ContentType.Pkcs12), null);
            var caPublic = X509CertificateLoader.LoadCertificate(ca.RawData);

            target.Set(caPublic, server);
        }
    }
}
