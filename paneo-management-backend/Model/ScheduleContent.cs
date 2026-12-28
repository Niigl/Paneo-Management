namespace paneo_management_backend.Model
{
    /// <summary>How long the content of a schedule stays on screen.</summary>
    public enum ContentEndMode
    {
        /// <summary>Until the next schedule for the device starts.</summary>
        UntilNextSchedule,
        /// <summary>Until <see cref="Schedule.ContentEndTime"/> (local time in <see cref="Schedule.ContentTimeZoneId"/>), then the screen is cleared.</summary>
        UntilTime
    }

    /// <summary>What a zone shows: one file, or a looping slideshow of several files (types can be mixed).</summary>
    public enum ZoneMode
    {
        Single,
        Slideshow
    }

    /// <summary>How a file is fitted into its zone.</summary>
    public enum ContentFit
    {
        /// <summary>Whole file visible, letterboxed.</summary>
        Contain,
        /// <summary>Zone filled, file cropped.</summary>
        Cover,
        /// <summary>Zone filled, file distorted.</summary>
        Stretch
    }

    /// <summary>
    /// A rectangular area of the screen. Position and size are percentages of the display, so the
    /// same layout works on every resolution. Zones of one schedule must not overlap.
    /// </summary>
    public class ScheduleZone
    {
        public int Id { get; set; }
        public int ScheduleId { get; set; }
        public Schedule? Schedule { get; set; }

        /// <summary>Order of the zone within the layout (0-based).</summary>
        public int Index { get; set; }

        public float X { get; set; }
        public float Y { get; set; }
        public float Width { get; set; }
        public float Height { get; set; }

        public ZoneMode Mode { get; set; } = ZoneMode.Single;

        public ICollection<ScheduleZoneItem> Items { get; set; } = new List<ScheduleZoneItem>();
    }

    /// <summary>A file (image, video or PDF) shown in a zone.</summary>
    public class ScheduleZoneItem
    {
        public int Id { get; set; }
        public int ZoneId { get; set; }
        public ScheduleZone? Zone { get; set; }

        /// <summary>Position in the slideshow (0-based).</summary>
        public int Order { get; set; }

        public string FileKey { get; set; } = string.Empty;

        /// <summary>
        /// Slideshow only: how long the item is shown. Null for a video means "until the video ends".
        /// Ignored in <see cref="ZoneMode.Single"/> (the item stays until the content ends; videos loop).
        /// </summary>
        public int? DurationSeconds { get; set; }

        public ContentFit Fit { get; set; } = ContentFit.Contain;

        /// <summary>PDF only: turn the page every n seconds. Null shows the first page only.</summary>
        public int? PdfPageSeconds { get; set; }
    }
}
