namespace paneo_management_backend.Model
{
    public class Schedule
    {
        public int Id { get; set; }
        public string ScheduleName { get; set; } = string.Empty;
        public string ScheduleDescription { get; set; } = string.Empty;

        public int DevicesId { get; set; }
        public ICollection<Devices> Devices { get; set; } = new List<Devices>();

        public ICollection<ScheduleFile> Files { get; set; } = new List<ScheduleFile>();
        public int WorkerId { get; set; }
        public Worker? Worker { get; set; }

        public ScheduleRecurring? Recurring { get; set; }

        public DateTime ScheduleDate { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }

    public enum RecurringFrequency
    {
        Hour,
        Day,
        Week,
        Month
    }

    [Flags]
    public enum WeekDays
    {
        None = 0,
        Monday = 1,
        Tuesday = 2,
        Wednesday = 4,
        Thursday = 8,
        Friday = 16,
        Saturday = 32,
        Sunday = 64
    }

    public class ScheduleRecurring
    {
        public int Id { get; set; }
        public int ScheduleId { get; set; }
        public Schedule? Schedule { get; set; }

        public RecurringFrequency Frequency { get; set; }
        public int Interval { get; set; } = 1;
        public WeekDays DaysOfWeek { get; set; } = WeekDays.None;
        public int? DayOfMonth { get; set; }

        public DateTime? EndDate { get; set; }
        public string TimeZoneId { get; set; } = "Europe/Vienna";
        public DateTime? NextRunAt { get; set; }
        public DateTime? LastRunAt { get; set; }
        public bool IsActive { get; set; } = true;
    }
}