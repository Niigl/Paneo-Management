using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using paneo_management_backend.Model;

namespace paneo_management_backend.DB
{
    public class ApplicationDbContext : IdentityDbContext<ApplicationUser>
    {
        public ApplicationDbContext(DbContextOptions<ApplicationDbContext> options) : base(options) { }

        public DbSet<ProviderUser> ProviderUsers => Set<ProviderUser>();

        public DbSet<AppSetting> AppSettings => Set<AppSetting>();

        public DbSet<Devices> Devices => Set<Devices>();

        public DbSet<Worker> Workers => Set<Worker>();
        public DbSet<Schedule> Schedules => Set<Schedule>();
        public DbSet<CaCertificate> CaCertificates => Set<CaCertificate>();
        public DbSet<ScheduleZone> ScheduleZones => Set<ScheduleZone>();
        public DbSet<ScheduleZoneItem> ScheduleZoneItems => Set<ScheduleZoneItem>();
        public DbSet<DeviceDisplay> DeviceDisplays => Set<DeviceDisplay>();

        protected override void OnModelCreating(ModelBuilder builder)
        {
            base.OnModelCreating(builder);
            builder.Entity<ApplicationUser>().ToTable("Users");

            builder.Entity<AppSetting>(e =>
            {
                e.ToTable("AppSettings");
                e.HasKey(x => x.Key);
                e.Property(x => x.Key).HasMaxLength(100);
                e.Property(x => x.Value).IsRequired().HasMaxLength(500);
            });

            builder.Entity<ProviderUser>(e =>
            {
                e.ToTable("ProviderUser");
                e.Property(x => x.Provider).HasMaxLength(100);
                e.Property(x => x.ProviderUserId).HasMaxLength(200);
                e.Property(x => x.FullName).HasMaxLength(300);
                e.Property(x => x.Email).HasMaxLength(320);

                e.HasIndex(x => new { x.Provider, x.ProviderUserId }).IsUnique();
            });

            builder.Entity<Devices>(e =>
            {
                e.ToTable("Devices");
                e.Property(x => x.CreatedAt).HasMaxLength(150);
                e.Property(x => x.DeviceName).HasMaxLength(100);
                e.Property(x => x.DeviceOS).HasMaxLength(100);
                e.Property(x => x.LastConnection).HasMaxLength(150);

                e.HasIndex(x => new {x.Id}).IsUnique();

                e.Property(x => x.Status)
                    .IsRequired()
                    .HasMaxLength(20)
                    .HasConversion<string>()
                    .HasDefaultValue(DeviceStatus.Manual);
                e.HasIndex(x => x.Status);

                e.HasIndex(x => x.RequestId).IsUnique();
                e.Property(x => x.Hostname).HasMaxLength(255);
                e.Property(x => x.DeviceIp).HasMaxLength(45);
                e.Property(x => x.KernelVersion).HasMaxLength(200);
                e.Property(x => x.AgentVersion).HasMaxLength(50);
                e.Property(x => x.Fingerprint).HasMaxLength(64);
                e.Property(x => x.CsrPem).HasMaxLength(4096);
                e.Property(x => x.PollSecretHash).HasMaxLength(32);

                e.Property(x => x.CertPem).HasMaxLength(8192);
                e.Property(x => x.CertThumbprint).HasMaxLength(64);
                e.Property(x => x.CertSerial).HasMaxLength(64);
                e.HasIndex(x => x.CertThumbprint).IsUnique();
                e.Property(x => x.PreviousCertThumbprint).HasMaxLength(64);

                e.Property(x => x.ApprovedBy).HasMaxLength(100);
                e.Property(x => x.RejectReason).HasMaxLength(500);
                e.HasIndex(x => x.ExpiresAt);

                e.HasOne(x => x.Worker)
                    .WithMany()
                    .HasForeignKey(x => x.WorkerId)
                    .OnDelete(DeleteBehavior.SetNull);

                e.Property(x => x.Version).IsRowVersion();
            });

            builder.Entity<Worker>(e =>
            {
                e.ToTable("Workers");
                e.HasKey(x => x.Id);

                e.Property(x => x.RequestId).IsRequired();
                e.HasIndex(x => x.RequestId).IsUnique();

                e.Property(x => x.WorkerName).IsRequired().HasMaxLength(100);
                e.Property(x => x.WorkerIp).IsRequired().HasMaxLength(45);
                e.Property(x => x.CsrPem).IsRequired().HasMaxLength(4096);
                e.Property(x => x.WorkerFingerprint).IsRequired().HasMaxLength(32);
                e.Property(x => x.PollSecretHash).IsRequired().HasMaxLength(32);

                e.Property(x => x.Status)
                    .IsRequired()
                    .HasMaxLength(20)
                    .HasConversion<string>()
                    .HasDefaultValue(WorkerStatus.Pending);
                e.HasIndex(x => x.Status);

                e.Property(x => x.CertPem).HasMaxLength(8192);
                e.Property(x => x.CertThumbprint).HasMaxLength(64);
                e.Property(x => x.CertSerial).HasMaxLength(64);
                e.HasIndex(x => x.CertThumbprint).IsUnique();
                e.Property(x => x.PreviousCertThumbprint).HasMaxLength(64);

                e.Property(x => x.CreatedAt).IsRequired().HasDefaultValueSql("now()");
                e.Property(x => x.ExpiresAt).IsRequired();
                e.HasIndex(x => x.ExpiresAt);

                e.Property(x => x.ApprovedBy).HasMaxLength(100);
                e.Property(x => x.RevokeReason).HasMaxLength(500);

                e.Property(x => x.RejectAt).HasMaxLength(100);
                e.Property(x => x.RejectReason).HasMaxLength(500);

                e.Property(x => x.Version).IsRowVersion();

            });

            builder.Entity<DeviceDisplay>(e =>
            {
                e.ToTable("DeviceDisplays");
                e.HasKey(x => x.Id);
                e.Property(x => x.Connector).IsRequired().HasMaxLength(64);
                e.Property(x => x.Name).HasMaxLength(64);
                e.Property(x => x.Manufacturer).HasMaxLength(8);
                e.Property(x => x.ConnectedAt).IsRequired().HasDefaultValueSql("now()");

                e.HasOne(x => x.Device)
                    .WithMany(d => d.Displays)
                    .HasForeignKey(x => x.DeviceId)
                    .OnDelete(DeleteBehavior.Cascade);

                e.HasIndex(x => new { x.DeviceId, x.Connector }).IsUnique();
            });

            builder.Entity<CaCertificate>(e =>
            {
                e.ToTable("CaCertificates");
                e.HasKey(x => x.Id);

                e.Property(x => x.CertPem).IsRequired().HasMaxLength(8192);
                e.Property(x => x.EncryptedKey).IsRequired();
                e.Property(x => x.CreatedAt).IsRequired().HasDefaultValueSql("now()");
                e.Property(x => x.NotAfter).IsRequired();
                e.Property(x => x.IsActive).IsRequired().HasDefaultValue(true);

                e.HasIndex(x => x.IsActive)
                    .IsUnique()
                    .HasFilter("\"IsActive\" = true");
            });

            builder.Entity<Schedule>(e =>
            {
                e.ToTable("Schedules");
                e.HasKey(x => x.Id);
                e.Property(x => x.ScheduleName).IsRequired().HasMaxLength(100);
                e.Property(x => x.ScheduleDescription).HasMaxLength(500);
                e.Property(x => x.ScheduleDate).IsRequired();
                e.Property(x => x.CreatedAt).IsRequired().HasDefaultValueSql("now()");
                e.Property(x => x.UpdatedAt).IsRequired().HasDefaultValueSql("now()");

                e.HasOne(x => x.Worker)
                    .WithMany()
                    .HasForeignKey(x => x.WorkerId)
                    .IsRequired()
                    .OnDelete(DeleteBehavior.Restrict);

                e.HasMany(x => x.Devices)
                    .WithMany(d => d.Schedules)
                    .UsingEntity(j => j.ToTable("ScheduleDevices"));

                e.HasOne(x => x.Recurring)
                    .WithOne(r => r.Schedule)
                    .HasForeignKey<ScheduleRecurring>(r => r.ScheduleId)
                    .OnDelete(DeleteBehavior.Cascade);

                e.Property(x => x.ContentLayout).IsRequired().HasMaxLength(32).HasDefaultValue("full");
                e.Property(x => x.ContentEndMode)
                    .IsRequired()
                    .HasMaxLength(32)
                    .HasConversion<string>();
                e.Property(x => x.ContentTimeZoneId).IsRequired().HasMaxLength(64).HasDefaultValue("Europe/Vienna");

                e.HasMany(x => x.Zones)
                    .WithOne(z => z.Schedule)
                    .HasForeignKey(z => z.ScheduleId)
                    .OnDelete(DeleteBehavior.Cascade);
            });

            builder.Entity<ScheduleZone>(e =>
            {
                e.ToTable("ScheduleZones");
                e.HasKey(x => x.Id);
                e.Property(x => x.Mode).IsRequired().HasMaxLength(16).HasConversion<string>();
                e.HasIndex(x => new { x.ScheduleId, x.Index }).IsUnique();

                e.HasMany(x => x.Items)
                    .WithOne(i => i.Zone)
                    .HasForeignKey(i => i.ZoneId)
                    .OnDelete(DeleteBehavior.Cascade);
            });

            builder.Entity<ScheduleZoneItem>(e =>
            {
                e.ToTable("ScheduleZoneItems");
                e.HasKey(x => x.Id);
                e.Property(x => x.FileKey).IsRequired().HasMaxLength(1024);
                e.Property(x => x.Fit).IsRequired().HasMaxLength(16).HasConversion<string>();
                e.HasIndex(x => new { x.ZoneId, x.Order }).IsUnique();
                e.HasIndex(x => x.FileKey);
            });
        }
    }
}
