using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using paneo_management_backend.Model;

namespace paneo_management_backend.DTOs
{
    public class RecurringDTO
    {
        [JsonConverter(typeof(JsonStringEnumConverter))]
        public RecurringFrequency Frequency { get; set; }

        [Range(1, 1000)]
        public int Interval { get; set; } = 1;

        [JsonConverter(typeof(JsonStringEnumConverter))]
        public WeekDays DaysOfWeek { get; set; }

        [Range(1, 31)]
        public int? DayOfMonth { get; set; }

        public DateTimeOffset? EndDate { get; set; }
        public string TimeZoneId { get; set; } = "Europe/Vienna";
        public bool IsActive { get; set; } = true;
    }
}