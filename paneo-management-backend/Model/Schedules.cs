namespace paneo_management_backend.Model
{
    public class Schedule
    {
        public int Id { get; set; }
        public string ScheduleName { get; set; } = string.Empty;
        public string ScheduleDescription { get; set; } = string.Empty;

        public int DevicesId { get; set; }
        public ICollection<Devices> Devices { get; set; } = new List<Devices>();

        public int WorkerId { get; set; }
        public Worker? Worker { get; set; }

        public DateTime ScheduleDate { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }
}