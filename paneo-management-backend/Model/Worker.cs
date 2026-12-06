namespace paneo_management_backend.Model
{
    public enum WorkerStatus { Pending, Approved, Registered, Rejected, Expired, Revoked }

    public class Worker
    {
        // For the Request
        public int Id { get; set; }
        public Guid RequestId { get; set; } = Guid.NewGuid();

        // The Worker
        public string WorkerName { get; set; } = string.Empty;
        public string WorkerIp { get; set; } = string.Empty;
        public string CsrPem { get; set; } = string.Empty;
        public string WorkerFingerprint { get; set; } = string.Empty;
        public byte[] PollSecretHash { get; set; } = Array.Empty<byte>();

        // Status of Request of Worker
        public WorkerStatus Status { get; set; } = WorkerStatus.Pending;

        // Signed Cert (after Approve)
        public string? CertPem { get; set; }
        public string? CertThumbprint { get; set; }
        /// <summary>
        /// Thumbprint of the certificate before the last renewal. Stays accepted until the new
        /// certificate is used for the first time, so a lost renewal response cannot lock out.
        /// </summary>
        public string? PreviousCertThumbprint { get; set; }
        public string? CertSerial { get; set; }
        public DateTime? CertNotAfter { get; set; }

        // Timestamp
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime ExpiresAt { get; set; }
        public DateTime? ApprovedAt { get; set; }
        public string? ApprovedBy { get; set; }
        public DateTime? RegisteredAt { get; set; }
        public DateTime? LastConnection { get; set; }
        public DateTime? RevokedAt { get; set; }
        public string? RevokeReason { get; set; }
        public DateTime? RejectAt { get; set; }
        public string? RejectReason { get; set; }

        public uint Version { get; set; }
    }
}
