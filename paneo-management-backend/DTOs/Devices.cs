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

}
