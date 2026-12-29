using Microsoft.EntityFrameworkCore;
using paneo_management_backend.DB;
using paneo_management_backend.Model;

namespace paneo_management_backend.Helpers
{
    /// <summary>Self-registration on the login page. Enabled until an admin turns it off.</summary>
    public static class RegistrationSettings
    {
        private const string Key = "Registration.Enabled";

        public static async Task<bool> IsEnabledAsync(ApplicationDbContext db)
        {
            var value = await db.AppSettings.AsNoTracking()
                .Where(s => s.Key == Key)
                .Select(s => s.Value)
                .FirstOrDefaultAsync();

            return value != bool.FalseString;
        }

        public static async Task SetEnabledAsync(ApplicationDbContext db, bool enabled)
        {
            var setting = await db.AppSettings.FindAsync(Key);
            if (setting is null)
                db.AppSettings.Add(setting = new AppSetting { Key = Key });

            setting.Value = enabled.ToString();
            await db.SaveChangesAsync();
        }
    }
}
