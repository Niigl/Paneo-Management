using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using paneo_management_backend.Model;

namespace paneo_management_backend.Helpers
{
    /// <summary>
    /// Local users keep their role in two places: the column AspNetUsers.Role (read by
    /// DbRolesClaimsTransformation) and the Identity table AspNetUserRoles (read by GetRolesAsync
    /// for the local JWT and the BFF cookie). The column is the source of truth; every role change
    /// goes through here so both stay identical.
    /// </summary>
    public static class UserRoles
    {
        public const string Admin = "Admin";
        public const string User = "User";
        public const string Scheduler = "Scheduler";

        public static readonly string[] All = { Admin, User, Scheduler };

        public static string[] Parse(string? roles) =>
            (roles ?? string.Empty)
                .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .Where(r => All.Contains(r))
                .Distinct()
                .ToArray();

        /// <summary>Sets the role column and AspNetUserRoles to exactly these roles.</summary>
        public static async Task<IdentityResult> SetRolesAsync(
            UserManager<ApplicationUser> userManager, ApplicationUser user, params string[] roles)
        {
            var target = roles.Where(r => All.Contains(r)).Distinct().ToArray();
            if (target.Length == 0)
                return IdentityResult.Failed(new IdentityError { Description = "No valid role given" });

            var current = await userManager.GetRolesAsync(user);

            var remove = current.Except(target).ToArray();
            if (remove.Length > 0)
            {
                var removed = await userManager.RemoveFromRolesAsync(user, remove);
                if (!removed.Succeeded) return removed;
            }

            var add = target.Except(current).ToArray();
            if (add.Length > 0)
            {
                var added = await userManager.AddToRolesAsync(user, add);
                if (!added.Succeeded) return added;
            }

            var column = string.Join(",", target);
            if (user.Role != column)
            {
                user.Role = column;
                return await userManager.UpdateAsync(user);
            }

            return IdentityResult.Success;
        }

        /// <summary>
        /// Startup repair for users whose two role stores drifted apart (e.g. roles changed by the old
        /// UpdateRole, which only wrote the column). The column wins; if it is empty, the Identity
        /// roles are taken over, and a user without any role becomes "User".
        /// </summary>
        public static async Task SyncAllAsync(UserManager<ApplicationUser> userManager, ILogger logger)
        {
            var users = await userManager.Users.ToListAsync();
            foreach (var user in users)
            {
                var current = await userManager.GetRolesAsync(user);
                var target = Parse(user.Role);
                if (target.Length == 0)
                    target = current.Where(r => All.Contains(r)).ToArray();
                if (target.Length == 0)
                    target = new[] { User };

                var inSync = user.Role == string.Join(",", target)
                             && current.Count == target.Length
                             && !current.Except(target).Any();
                if (inSync) continue;

                var result = await SetRolesAsync(userManager, user, target);
                if (result.Succeeded)
                    logger.LogInformation("Rollen von {Email} abgeglichen: {Roles}", user.Email, string.Join(",", target));
                else
                    logger.LogWarning("Rollen von {Email} konnten nicht abgeglichen werden: {Errors}",
                        user.Email, string.Join("; ", result.Errors.Select(e => e.Description)));
            }
        }
    }
}
