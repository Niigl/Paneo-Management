using Microsoft.AspNetCore.Identity;
using paneo_management_backend.Model;

namespace paneo_management_backend.Helpers
{
    /// <summary>
    /// Creates the first local admin from Bootstrap:AdminEmail / AdminPassword / AdminFullName.
    /// Only runs while no local admin exists: once there is one, the variables are ignored
    /// and can be removed from the configuration.
    /// </summary>
    public static class AdminBootstrap
    {
        public static async Task EnsureAdminAsync(
            UserManager<ApplicationUser> userManager, IConfiguration config, ILogger logger)
        {
            var section = config.GetSection("Bootstrap");
            var email = section["AdminEmail"]?.Trim();
            var password = section["AdminPassword"];
            var fullName = section["AdminFullName"]?.Trim();
            var configured = !string.IsNullOrEmpty(email) || !string.IsNullOrEmpty(password);

            var admins = await userManager.GetUsersInRoleAsync(UserRoles.Admin);
            if (admins.Count > 0)
            {
                if (configured)
                    logger.LogWarning(
                        "Es gibt bereits einen lokalen Admin, Bootstrap:AdminEmail/AdminPassword werden ignoriert und koennen aus der Konfiguration entfernt werden.");
                return;
            }

            if (string.IsNullOrEmpty(email))
            {
                logger.LogWarning(
                    "Kein lokaler Admin vorhanden. Setze Bootstrap__AdminEmail und Bootstrap__AdminPassword, um beim naechsten Start einen anzulegen.");
                return;
            }

            var user = await userManager.FindByEmailAsync(email);
            if (user is null)
            {
                if (string.IsNullOrEmpty(password))
                    throw new InvalidOperationException("Bootstrap:AdminPassword fehlt, um den Admin " + email + " anzulegen.");

                user = new ApplicationUser
                {
                    UserName = email,
                    Email = email,
                    FullName = string.IsNullOrEmpty(fullName) ? email : fullName,
                    EmailConfirmed = true,
                };

                var created = await userManager.CreateAsync(user, password);
                if (!created.Succeeded)
                    throw new InvalidOperationException("Admin " + email + " konnte nicht angelegt werden: "
                        + string.Join("; ", created.Errors.Select(e => e.Description)));

                logger.LogInformation("Lokaler Admin {Email} wurde angelegt.", email);
            }
            else
            {
                // Account already exists (e.g. registered before): promote it, keep its password.
                logger.LogInformation("Bestehender Benutzer {Email} wird zum Admin.", email);
            }

            var roles = await UserRoles.SetRolesAsync(userManager, user, UserRoles.Admin);
            if (!roles.Succeeded)
                throw new InvalidOperationException("Admin-Rolle fuer " + email + " konnte nicht gesetzt werden: "
                    + string.Join("; ", roles.Errors.Select(e => e.Description)));

            logger.LogWarning(
                "Bootstrap abgeschlossen. Entferne jetzt Bootstrap__AdminEmail und Bootstrap__AdminPassword aus der Konfiguration.");
        }
    }
}
