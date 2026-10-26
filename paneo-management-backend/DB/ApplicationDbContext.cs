using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using paneo_management_backend.Model;

namespace paneo_management_backend.DB
{
    public class ApplicationDbContext : IdentityDbContext<ApplicationUser>
    {
        public ApplicationDbContext(DbContextOptions<ApplicationDbContext> options) : base(options) { }

        public DbSet<ProviderUser> ProviderUsers => Set<ProviderUser>();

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
        }
    }
}
