namespace paneo_management_backend.Model
{
    public class Devices
    {
        public int Id { get; set; }
        public string DeviceName { get; set; } = string.Empty;
        public string DeviceOS { get; set; } = string.Empty;
        public ICollection<Schedule> Schedules { get; set; } = new List<Schedule>();
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime LastConnection { get; set; }

    }
}
