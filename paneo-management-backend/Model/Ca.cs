namespace paneo_management_backend.Model
{
    public class CaCertificate
    {
        public int Id { get; set; }
        public string CertPem { get; set; } = string.Empty;
        public byte[] EncryptedKey { get; set; } = Array.Empty<byte>();
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime NotAfter { get; set; }
        public bool IsActive { get; set; } = true;
    }
}
