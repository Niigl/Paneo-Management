using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using paneo_management_backend.Model;

namespace paneo_management_backend.DB
{
    public class ApplicationDbContext : IdentityDbContext<ApplicationUser>
    {
        public ApplicationDbContext(DbContextOptions<ApplicationDbContext> options) : base(options) { }

        public DbSet<ProviderUser> ProviderUsers => Set<ProviderUser>();

        public DbSet<Devices> Devices => Set<Devices>();

        protected override void OnModelCreating(ModelBuilder builder)
        {
            base.OnModelCreating(builder);
            builder.Entity<ApplicationUser>().ToTable("Users");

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
            });

        }
    }
}
