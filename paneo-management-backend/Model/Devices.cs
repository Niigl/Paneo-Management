namespace paneo_management_backend.Model
{
    /// <summary>
    /// Manual = created by an admin without the agent. All other values belong to the
    /// self-registration flow (device -> worker -> master).
    /// </summary>
    public enum DeviceStatus { Manual, Pending, Approved, Registered, Rejected, Expired, Revoked }

    public class Devices
    {
        public int Id { get; set; }
        public string DeviceName { get; set; } = string.Empty;
        public string DeviceOS { get; set; } = string.Empty;
        public ICollection<Schedule> Schedules { get; set; } = new List<Schedule>();
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime LastConnection { get; set; }

        // --- Registration request (relayed by a worker) ---------------------------------
        public DeviceStatus Status { get; set; } = DeviceStatus.Manual;
        public Guid? RequestId { get; set; }
        public string? Hostname { get; set; }
        public string? DeviceIp { get; set; }
        public string? KernelVersion { get; set; }
        public string? AgentVersion { get; set; }
        public string? Fingerprint { get; set; }
        public string? CsrPem { get; set; }
        public byte[]? PollSecretHash { get; set; }

        /// <summary>Worker that relayed the registration / the device is connected to.</summary>
        public int? WorkerId { get; set; }
        public Worker? Worker { get; set; }

        // --- Signed certificate (after approve) ------------------------------------------
        public string? CertPem { get; set; }
        public string? CertThumbprint { get; set; }
        /// <summary>
        /// Thumbprint of the certificate before the last renewal. Stays accepted until the new
        /// certificate is used for the first time, so a lost renewal response cannot lock out.
        /// </summary>
        public string? PreviousCertThumbprint { get; set; }
        public string? CertSerial { get; set; }
        public DateTime? CertNotAfter { get; set; }

        // --- Timestamps --------------------------------------------------------------------
        public DateTime? ExpiresAt { get; set; }
        public DateTime? ApprovedAt { get; set; }
        public string? ApprovedBy { get; set; }
        public DateTime? RegisteredAt { get; set; }
        public DateTime? RejectAt { get; set; }
        public string? RejectReason { get; set; }

        // --- Last reported status ------------------------------------------------------------
        public long? UptimeSeconds { get; set; }
        public float? CpuUsagePercent { get; set; }
        public long? MemoryTotalBytes { get; set; }
        public long? MemoryUsedBytes { get; set; }

        /// <summary>Currently connected displays (from the last status report).</summary>
        public ICollection<DeviceDisplay> Displays { get; set; } = new List<DeviceDisplay>();

        public uint Version { get; set; }
    }
}
