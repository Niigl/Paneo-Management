using System.ComponentModel.DataAnnotations;

namespace paneo_management_backend.DTOs
{
    public class DevicesDto
    {
        public int Id { get; set; }
        public string DeviceName { get; set; } = string.Empty;
        public string DeviceOS { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; }
        public DateTime LastConnection { get; set; }

        // Registration (self-registered devices only)
        public string Status { get; set; } = string.Empty;
        public Guid? RequestId { get; set; }
        public string? Hostname { get; set; }
        public string? DeviceIp { get; set; }
        public string? Fingerprint { get; set; }
        public string? AgentVersion { get; set; }
        public int? WorkerId { get; set; }
        public DateTime? ExpiresAt { get; set; }
        public DateTime? RegisteredAt { get; set; }
        public DateTime? CertNotAfter { get; set; }
        public string? RejectReason { get; set; }
        public long? UptimeSeconds { get; set; }
        public float? CpuUsagePercent { get; set; }
        public long? MemoryTotalBytes { get; set; }
        public long? MemoryUsedBytes { get; set; }
    }

    public class createDeviceDto
    {
        public int Id { get; set; }
        [Required]
        public string DeviceName { get; set; } = string.Empty;
        [Required]
        public string DeviceOS { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }

    public class RejectDevice
    {
        [StringLength(500)]
        public string RejectReason { get; set; } = string.Empty;
    }
}
