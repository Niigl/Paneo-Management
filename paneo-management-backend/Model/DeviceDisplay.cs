namespace paneo_management_backend.Model
{
    /// <summary>
    /// A monitor connected to a device, as last reported by the device agent (EDID data).
    /// The list is replaced on every status report: unplugged displays are removed.
    /// </summary>
    public class DeviceDisplay
    {
        public int Id { get; set; }
        public int DeviceId { get; set; }
        public Devices? Device { get; set; }

        /// <summary>DRM connector, e.g. HDMI-A-1.</summary>
        public string Connector { get; set; } = string.Empty;
        public string? Name { get; set; }
        public string? Manufacturer { get; set; }

        /// <summary>Preferred (native) resolution.</summary>
        public int WidthPx { get; set; }
        public int HeightPx { get; set; }

        /// <summary>Physical size of the visible area (0 = unknown).</summary>
        public int WidthMm { get; set; }
        public int HeightMm { get; set; }
        public float DiagonalInches { get; set; }

        /// <summary>When this display was first reported on this connector.</summary>
        public DateTime ConnectedAt { get; set; } = DateTime.UtcNow;
    }
}
