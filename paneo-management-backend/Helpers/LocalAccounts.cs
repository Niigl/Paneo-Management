using Microsoft.AspNetCore.Identity;
using paneo_management_backend.Model;

namespace paneo_management_backend.Helpers
{
    /// <summary>Shared by self-registration and "create user" in the user management.</summary>
    public static class LocalAccounts
    {
        public static async Task<IdentityResult> CreateAsync(UserManager<ApplicationUser> userManager,
            string fullName, string email, string password, string role)
        {
            email = email.Trim();
            fullName = fullName.Trim();

            if (email.Length == 0 || fullName.Length == 0 || password.Length == 0)
                return IdentityResult.Failed(new IdentityError { Description = "Name, email and password are required." });

            if (await userManager.FindByEmailAsync(email) != null)
                return IdentityResult.Failed(new IdentityError { Description = "Email is already registered." });

            var user = new ApplicationUser
            {
                UserName = email,
                Email = email,
                FullName = fullName,
            };

            var created = await userManager.CreateAsync(user, password);
            if (!created.Succeeded) return created;

            return await UserRoles.SetRolesAsync(userManager, user, role);
        }

        public static object Error(string message, IdentityResult result) => new
        {
            message = message + " " + string.Join(" ", result.Errors.Select(e => e.Description)),
            errors = result.Errors
        };
    }
}
