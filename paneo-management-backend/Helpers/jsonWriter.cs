using System.Text.Json;
using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace paneo_management_backend.Helpers
{
    public static class jsonWriter
    {
        public static Task WriteAsync(HttpContext context, HealthReport report)
        {
            context.Response.ContentType = "application/json; charset=utf-8";

            var result = new
            {
                status = report.Status.ToString(),
                totalDurationMs = report.TotalDuration.TotalMilliseconds,
                server_time_utc = DateTimeOffset.UtcNow.ToUnixTimeSeconds(),
                version = typeof(jsonWriter).Assembly.GetName().Version?.ToString(),
                checks = report.Entries.Select(e => new
                {
                    name = e.Key,
                    status = e.Value.Status.ToString(),
                    description = e.Value.Description,
                    durationMs = e.Value.Duration.TotalMilliseconds,
                    tags = e.Value.Tags,
                    data = e.Value.Data,
                    error = e.Value.Exception?.Message
                })
            };

            return context.Response.WriteAsync(
                JsonSerializer.Serialize(result, new JsonSerializerOptions
                {
                    PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
                    WriteIndented = true
                }));
        }
    }
}
