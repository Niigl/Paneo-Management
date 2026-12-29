using System.Security.Cryptography;
using Google.Protobuf;
using paneo_management_backend.Model;
using Proto = Paneo.Content.V1;

namespace paneo_management_backend.Services
{
    /// <summary>Maps schedules and their timeline to the plan a device executes.</summary>
    public static class SchedulePlanBuilder
    {
        public static Proto.SchedulePlan Build(
            IEnumerable<Schedule> schedules, IReadOnlyCollection<TimelineSlot> timeline, IEnumerable<Proto.ContentFile> files)
        {
            var plan = new Proto.SchedulePlan();
            var used = timeline.Select(t => t.ScheduleId).ToHashSet();

            foreach (var schedule in schedules.Where(s => used.Contains(s.Id)).OrderBy(s => s.Id))
            {
                var content = new Proto.ScheduleContent { ScheduleId = schedule.Id, Name = schedule.ScheduleName };
                content.Zones.AddRange(schedule.Zones.OrderBy(z => z.Index).Select(Map));
                plan.Schedules.Add(content);
            }

            plan.Timeline.AddRange(timeline.Select(t => new Proto.TimelineEntry
            {
                ScheduleId = t.ScheduleId,
                StartUnixMs = new DateTimeOffset(t.StartUtc).ToUnixTimeMilliseconds(),
                EndUnixMs = t.EndUtc is { } end ? new DateTimeOffset(end).ToUnixTimeMilliseconds() : 0
            }));
            plan.Files.AddRange(files);

            // Hash of everything above: the device only downloads the plan when something changed.
            plan.Revision = Convert.ToHexString(SHA256.HashData(plan.ToByteArray()));
            return plan;
        }

        private static Proto.Zone Map(ScheduleZone zone)
        {
            var result = new Proto.Zone
            {
                X = zone.X,
                Y = zone.Y,
                Width = zone.Width,
                Height = zone.Height,
                Slideshow = zone.Mode == ZoneMode.Slideshow
            };
            result.Items.AddRange(zone.Items.OrderBy(i => i.Order).Select(i => new Proto.ZoneItem
            {
                FileKey = i.FileKey,
                DurationSeconds = (uint)Math.Max(0, i.DurationSeconds ?? 0),
                Fit = i.Fit switch
                {
                    ContentFit.Cover => Proto.ContentFit.Cover,
                    ContentFit.Stretch => Proto.ContentFit.Stretch,
                    _ => Proto.ContentFit.Contain
                },
                PdfPageSeconds = (uint)Math.Max(0, i.PdfPageSeconds ?? 0)
            }));
            return result;
        }
    }
}
