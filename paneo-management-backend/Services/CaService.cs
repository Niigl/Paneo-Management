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
    }
}
