namespace paneo_management_backend.Model
{
    public class Schedule
    {
        public int Id { get; set; }
        public string ScheduleName { get; set; } = string.Empty;
        public string ScheduleDescription { get; set; } = string.Empty;

        public int DevicesId { get; set; }
        public ICollection<Devices> Devices { get; set; } = new List<Devices>();

        // --- Content: what the devices show and for how long ---------------------------------
        /// <summary>Layout template the zones were created from (e.g. "full", "cols-2"); used by the editor.</summary>
        public string ContentLayout { get; set; } = "full";
        public ContentEndMode ContentEndMode { get; set; } = ContentEndMode.UntilNextSchedule;
        /// <summary>Only for <see cref="ContentEndMode.UntilTime"/>: local time of day the content ends.</summary>
        public TimeOnly? ContentEndTime { get; set; }
        /// <summary>Time zone <see cref="ContentEndTime"/> is meant in.</summary>
        public string ContentTimeZoneId { get; set; } = "Europe/Vienna";
        public ICollection<ScheduleZone> Zones { get; set; } = new List<ScheduleZone>();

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