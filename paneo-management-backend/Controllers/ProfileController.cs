using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using paneo_management_backend.DTOs;
using paneo_management_backend.Helpers;
using paneo_management_backend.Model;

namespace paneo_management_backend.Controllers
{
    [ApiController]
    [Route("api/v1/[controller]")]
    public class ProfileController : ControllerBase
    {
        [Authorize]
        [HttpGet("me")]
        public IActionResult GetMyProfile() => Ok(new
        {
            userId = User.GetUserId(),
            email = User.GetEmail(),
            fullName = User.GetFullName(),
            roles = User.GetRoles(),
            source = User.Identity?.AuthenticationType
        });

        private readonly UserManager<ApplicationUser> _userManager;

        public ProfileController(UserManager<ApplicationUser> userManager) => _userManager = userManager;

        // Local users only: Keycloak/Entra passwords are managed by the identity provider.
        [Authorize]
        [HttpPut("password")]
        public async Task<IActionResult> ChangePassword([FromBody] changePasswordDto dto)
        {
            var userId = User.GetUserId();
            var user = userId is null ? null : await _userManager.FindByIdAsync(userId);
            if (user is null)
                return BadRequest(new { message = "Only local users can change their password here." });

            if (await _userManager.IsLockedOutAsync(user))
                return BadRequest(new { message = "User account is locked. Try again later." });

            var result = await _userManager.ChangePasswordAsync(user, dto.CurrentPassword, dto.NewPassword);
            if (!result.Succeeded)
            {
                // A wrong current password counts like a failed login, so it cannot be guessed endlessly.
                if (result.Errors.Any(e => e.Code == nameof(IdentityErrorDescriber.PasswordMismatch)))
                    await _userManager.AccessFailedAsync(user);

                return BadRequest(LocalAccounts.Error("Password change failed.", result));
            }

            await _userManager.ResetAccessFailedCountAsync(user);
            return NoContent();
        }
    }
}
