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
        public string? WorkerName { get; set; }
        public DateTime? ExpiresAt { get; set; }
        public DateTime? RegisteredAt { get; set; }
        public DateTime? CertNotAfter { get; set; }
        public string? RejectReason { get; set; }
        public long? UptimeSeconds { get; set; }
        public float? CpuUsagePercent { get; set; }
        public long? MemoryTotalBytes { get; set; }
        public long? MemoryUsedBytes { get; set; }
        public List<DeviceDisplayDto> Displays { get; set; } = new();
    }

    public class DeviceDisplayDto
    {
        public string Connector { get; set; } = string.Empty;
        public string? Name { get; set; }
        public string? Manufacturer { get; set; }
        public int WidthPx { get; set; }
        public int HeightPx { get; set; }
        public int WidthMm { get; set; }
        public int HeightMm { get; set; }
        public float DiagonalInches { get; set; }
        public DateTime ConnectedAt { get; set; }
    }

    public class createDeviceDto
    {
        public int Id { get; set; }
        [Required]
        public string DeviceName { get; set; } = string.Empty;
        /// <summary>Manual devices are always of type "custom"; the value is ignored on create.</summary>
        public string DeviceOS { get; set; } = DeviceManagerDefaults.ManualDeviceOS;
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        /// <summary>Worker the device is assigned to (must be approved/registered).</summary>
        [Required, Range(1, int.MaxValue)]
        public int? WorkerId { get; set; }

        /// <summary>Optional displays of the device (entered by hand, agent devices report their own).</summary>
        [MaxLength(8)]
        public List<ManualDisplayDto>? Displays { get; set; }
    }

    public static class DeviceManagerDefaults
    {
        public const string ManualDeviceOS = "custom";

        /// <summary>Remote management exists for Linux devices only (self-registered, not Windows).</summary>
        public static bool IsLinux(string deviceOs) =>
            deviceOs != ManualDeviceOS && !deviceOs.StartsWith("Windows", StringComparison.OrdinalIgnoreCase);
    }

    public class ManualDisplayDto
    {
        [StringLength(64)]
        public string? Name { get; set; }

        /// <summary>Screen diagonal in inches.</summary>
        [Range(1, 1000)]
        public float DiagonalInches { get; set; }

        [Range(0, 100_000)]
        public int WidthPx { get; set; }

        [Range(0, 100_000)]
        public int HeightPx { get; set; }
    }

    public class RejectDevice
    {
        [StringLength(500)]
        public string RejectReason { get; set; } = string.Empty;
    }
}
