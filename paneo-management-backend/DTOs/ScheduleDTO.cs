using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using paneo_management_backend.Model;

namespace paneo_management_backend.DTOs
{
    public record ScheduleDTO(
        int Id,
        string ScheduleName,
        string ScheduleDescription,
        DateTime ScheduleDate,
        int WorkerId,
        string WorkerName,
        List<DevicesDto> Devices,
        RecurringDTO? Recurring,
        ScheduleContentDTO Content,
        /// <summary>All files used by the content (distinct), for lists and search.</summary>
        List<string> FileKeys);

    public class CreateScheduleDTO
    {
        [Required, MaxLength(100)]
        public string ScheduleName { get; set; } = string.Empty;
        [MaxLength(500)]
        public string ScheduleDescription { get; set; } = string.Empty;
        public DateTimeOffset ScheduleDate { get; set; }
        public int WorkerId { get; set; }
        public RecurringDTO? Recurring { get; set; }
        [Required, MinLength(1)]
        public List<int> DeviceIds { get; set; } = new();
        /// <summary>What the devices show. Required: a schedule without content has nothing to run.</summary>
        [Required]
        public ScheduleContentDTO Content { get; set; } = new();
    }

    /// <summary>The screen layout of a schedule: zones with their files, and how long it stays on screen.</summary>
    public class ScheduleContentDTO
    {
        public const int MaxZones = 16;
        public const int MaxItemsPerZone = 200;

        [Required, MaxLength(32), RegularExpression("^[a-z0-9-]+$")]
        public string Layout { get; set; } = "full";

        [JsonConverter(typeof(JsonStringEnumConverter))]
        public ContentEndMode EndMode { get; set; } = ContentEndMode.UntilNextSchedule;

        /// <summary>"HH:mm" or "HH:mm:ss", required for <see cref="ContentEndMode.UntilTime"/>.</summary>
        public TimeOnly? EndTime { get; set; }

        [MaxLength(64)]
        public string TimeZoneId { get; set; } = "Europe/Vienna";

        [Required, MinLength(1), MaxLength(MaxZones)]
        public List<ScheduleZoneDTO> Zones { get; set; } = new();
    }

    /// <summary>A screen area in percent of the display (0–100).</summary>
    public class ScheduleZoneDTO
    {
        [Range(0, 100)] public float X { get; set; }
        [Range(0, 100)] public float Y { get; set; }
        [Range(0.5, 100)] public float Width { get; set; } = 100;
        [Range(0.5, 100)] public float Height { get; set; } = 100;

        [JsonConverter(typeof(JsonStringEnumConverter))]
        public ZoneMode Mode { get; set; } = ZoneMode.Single;

        [Required, MinLength(1), MaxLength(ScheduleContentDTO.MaxItemsPerZone)]
        public List<ScheduleZoneItemDTO> Items { get; set; } = new();
    }

    public class ScheduleZoneItemDTO
    {
        [Required, MaxLength(1024)]
        public string FileKey { get; set; } = string.Empty;

        /// <summary>Slideshow: seconds on screen. Null for videos = until the video ends.</summary>
        [Range(1, 86_400)]
        public int? DurationSeconds { get; set; }

        [JsonConverter(typeof(JsonStringEnumConverter))]
        public ContentFit Fit { get; set; } = ContentFit.Contain;

        /// <summary>PDF: turn the page every n seconds; null = first page only.</summary>
        [Range(1, 3_600)]
        public int? PdfPageSeconds { get; set; }
    }
}
