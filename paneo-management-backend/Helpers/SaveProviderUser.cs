using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.EntityFrameworkCore;
using paneo_management_backend.DB;
using paneo_management_backend.Model;

namespace paneo_management_backend.Helpers
{
    public static class ProviderUserHelper
    {
        public static async Task SaveProviderUserAsync(TicketReceivedContext ctx, string provider)
        {
            var principal = ctx.Principal;
            if (principal is null) return;

            // Entra: "sub" ist pro App unterschiedlich, "oid" ist die stabile Object-ID des Users.
            var providerUserId = principal.FindFirstValue("oid") ?? principal.FindFirstValue("sub");
            if (string.IsNullOrEmpty(providerUserId)) return;

            var db = ctx.HttpContext.RequestServices.GetRequiredService<ApplicationDbContext>();

            var exists = await db.ProviderUsers
                .AnyAsync(u => u.Provider == provider && u.ProviderUserId == providerUserId);
            if (exists) return;

            db.ProviderUsers.Add(new ProviderUser
            {
                Provider = provider,
                ProviderUserId = providerUserId,
                FullName = principal.FindFirstValue("name") ?? "",
                Email = principal.FindFirstValue("email")
                        ?? principal.FindFirstValue("preferred_username")
                        ?? ""
            });

            try
            {
                await db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
            }
        }
    }
}