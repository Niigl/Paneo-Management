using System.ComponentModel.DataAnnotations;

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
        public List<string> FileKeys { get; set; } = new();
    }
}
