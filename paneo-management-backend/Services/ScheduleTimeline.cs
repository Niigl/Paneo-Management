using paneo_management_backend.Model;

namespace paneo_management_backend.Services
{
    /// <summary>One start of a schedule. EndUtc null = until the next schedule starts.</summary>
    public readonly record struct TimelineSlot(int ScheduleId, DateTime StartUtc, DateTime? EndUtc);

    /// <summary>
    /// Turns schedules (one-off or recurring) into concrete UTC times. Same rules as the calendar
    /// in the frontend (recurrence.js), evaluated in the time zone stored with the schedule.
    /// </summary>
    public static class ScheduleTimeline
    {
        private const int MaxIterations = 100_000;

        /// <summary>
        /// For every schedule: the last start at or before <paramref name="nowUtc"/> (it may still be on
        /// screen) and all starts up to <paramref name="untilUtc"/>. Sorted so that the later entry wins.
        /// </summary>
        public static List<TimelineSlot> Build(IEnumerable<Schedule> schedules, DateTime nowUtc, DateTime untilUtc)
        {
            var result = new List<(TimelineSlot Slot, DateTime Updated)>();
            foreach (var schedule in schedules)
            {
                // A paused series is not shown at all.
                if (schedule.Recurring is { IsActive: false }) continue;

                DateTime? current = null;
                var upcoming = new List<DateTime>();
                foreach (var start in Starts(schedule, nowUtc))
                {
                    if (start > untilUtc) break;
                    if (start <= nowUtc) current = start;
                    else upcoming.Add(start);
                }
                if (current is { } c) upcoming.Insert(0, c);

                foreach (var start in upcoming)
                    result.Add((new TimelineSlot(schedule.Id, start, EndOf(schedule, start)), schedule.UpdatedAt));
            }

            return result
                .OrderBy(x => x.Slot.StartUtc)
                .ThenBy(x => x.Updated)
                .ThenBy(x => x.Slot.ScheduleId)
                .Select(x => x.Slot)
                .ToList();
        }

        /// <summary>Starts in ascending order; long-running series are fast-forwarded close to "now".</summary>
        private static IEnumerable<DateTime> Starts(Schedule schedule, DateTime nowUtc)
        {
            var first = DateTime.SpecifyKind(schedule.ScheduleDate, DateTimeKind.Utc);
            var rec = schedule.Recurring;
            if (rec is null)
            {
                yield return first;
                yield break;
            }

            var zone = Zone(rec.TimeZoneId);
            var interval = Math.Max(1, rec.Interval);
            var end = rec.EndDate is { } e ? DateTime.SpecifyKind(e, DateTimeKind.Utc) : DateTime.MaxValue;
            var localFirst = TimeZoneInfo.ConvertTimeFromUtc(first, zone);
            // Where the search starts: at "now", or at the end of an already finished series.
            var from = nowUtc < end ? nowUtc : end;
            var elapsed = from > first ? from - first : TimeSpan.Zero;

            IEnumerable<DateTime> candidates = rec.Frequency switch
            {
                RecurringFrequency.Hour => Hourly(),
                RecurringFrequency.Day => Daily(),
                RecurringFrequency.Week => Weekly(),
                RecurringFrequency.Month => Monthly(),
                _ => [first]
            };

            foreach (var start in candidates)
            {
                if (start > end) yield break;
                if (start >= first) yield return start;
            }

            // Hours are absolute, everything else keeps the local time of day across DST changes.
            IEnumerable<DateTime> Hourly()
            {
                var skip = Math.Max(0, (long)(elapsed.TotalHours / interval) - 1);
                for (var k = skip; k < skip + MaxIterations; k++)
                    yield return first.AddHours((double)k * interval);
            }

            IEnumerable<DateTime> Daily()
            {
                var skip = Math.Max(0, (int)(elapsed.TotalDays / interval) - 2);
                for (var k = skip; k < skip + MaxIterations; k++)
                    yield return ToUtc(localFirst.AddDays((double)k * interval), zone);
            }

            IEnumerable<DateTime> Weekly()
            {
                var startIndex = WeekdayIndex(localFirst.DayOfWeek);
                var days = Enumerable.Range(0, 7).Where(i => ((int)rec.DaysOfWeek & (1 << i)) != 0).ToList();
                if (days.Count == 0) days.Add(startIndex);
                var monday = localFirst.AddDays(-startIndex);

                var skip = Math.Max(0, (int)(elapsed.TotalDays / (interval * 7)) - 2);
                for (var k = skip; k < skip + MaxIterations; k++)
                    foreach (var day in days)
                        yield return ToUtc(monday.AddDays((double)k * interval * 7 + day), zone);
            }

            IEnumerable<DateTime> Monthly()
            {
                var dayOfMonth = rec.DayOfMonth ?? localFirst.Day;
                var local = TimeZoneInfo.ConvertTimeFromUtc(from, zone);
                var months = (local.Year - localFirst.Year) * 12 + local.Month - localFirst.Month;
                var skip = Math.Max(0, months / interval - 2);
                var firstOfMonth = new DateTime(localFirst.Year, localFirst.Month, 1);

                for (var k = skip; k < skip + MaxIterations; k++)
                {
                    var month = firstOfMonth.AddMonths(k * interval);
                    var day = Math.Min(dayOfMonth, DateTime.DaysInMonth(month.Year, month.Month));
                    yield return ToUtc(month.AddDays(day - 1).Add(localFirst.TimeOfDay), zone);
                }
            }
        }

        /// <summary>UntilTime: the first time the configured local time of day is reached after the start.</summary>
        private static DateTime? EndOf(Schedule schedule, DateTime startUtc)
        {
            if (schedule.ContentEndMode != ContentEndMode.UntilTime || schedule.ContentEndTime is not { } time)
                return null;

            var zone = Zone(schedule.ContentTimeZoneId);
            var day = TimeZoneInfo.ConvertTimeFromUtc(startUtc, zone).Date;
            var end = ToUtc(day.Add(time.ToTimeSpan()), zone);
            return end > startUtc ? end : ToUtc(day.AddDays(1).Add(time.ToTimeSpan()), zone);
        }

        private static int WeekdayIndex(DayOfWeek day) => ((int)day + 6) % 7; // Monday = 0

        private static TimeZoneInfo Zone(string id) =>
            TimeZoneInfo.TryFindSystemTimeZoneById(id, out var zone) ? zone : TimeZoneInfo.Utc;

        private static DateTime ToUtc(DateTime local, TimeZoneInfo zone)
        {
            local = DateTime.SpecifyKind(local, DateTimeKind.Unspecified);
            // A time skipped by the spring DST change happens one hour later.
            if (zone.IsInvalidTime(local)) local = local.AddHours(1);
            // A time that exists twice in autumn means the first one, like in the frontend calendar.
            if (zone.IsAmbiguousTime(local))
                return DateTime.SpecifyKind(local - zone.GetAmbiguousTimeOffsets(local).Max(), DateTimeKind.Utc);
            return TimeZoneInfo.ConvertTimeToUtc(local, zone);
        }
    }
}
