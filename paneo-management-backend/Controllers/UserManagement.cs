using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using paneo_management_backend.Model;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using paneo_management_backend.DB;
using paneo_management_backend.DTOs;
using paneo_management_backend.Helpers;

[ApiController]
[Route("api/v1/[controller]")]
public class UsersManagementController : ControllerBase
{
    private readonly ApplicationDbContext _db;
    private readonly UserManager<ApplicationUser> _userManager;

    public UsersManagementController(ApplicationDbContext db, UserManager<ApplicationUser> userManager)
    {
        _db = db;
        _userManager = userManager;
    }

    [Authorize(Policy = "AdminOnly")]
    [HttpGet("collectUser")]
    public async Task<IActionResult> GetAllUsers()
    {
        var providerUsers = await _db.ProviderUsers
            .AsNoTracking()
            .Select(u => new collectUserDto
            {
                Id = u.ProviderUserId,
                Source = u.Provider,
                FullName = u.FullName,
                Email = u.Email,

            }).ToListAsync();

        var localUsers = await _db.Users
            .AsNoTracking()
            .Select(u => new collectUserDto
            {
                Id = u.Id,
                Source = "local",
                FullName = u.FullName,
                Email = u.Email ?? "",
                Role = u.Role
            })
            .ToListAsync();

        var all = localUsers
            .Concat(providerUsers)
            .OrderBy(u => u.FullName)
            .ToList();

        return Ok(all);
    }

    // Creating users stays possible while self-registration is disabled.
    [Authorize(Policy = "AdminOnly")]
    [HttpPost]
    public async Task<IActionResult> CreateUser([FromBody] createUserDto dto)
    {
        if (!UserRoles.All.Contains(dto.Role))
            return BadRequest(new { message = "Invalid role" });

        var result = await LocalAccounts.CreateAsync(_userManager, dto.FullName, dto.Email, dto.Password, dto.Role);
        if (!result.Succeeded)
            return BadRequest(LocalAccounts.Error("User creation failed.", result));

        return NoContent();
    }

    // Sets a new password for another local user (no old password needed).
    // The own password is changed in the profile, which asks for the current one.
    [Authorize(Policy = "AdminOnly")]
    [HttpPut("{id}/password")]
    public async Task<IActionResult> SetPassword(string id, [FromBody] setPasswordDto dto)
    {
        if (id == User.GetUserId())
            return BadRequest(new { message = "Change your own password in your profile." });

        var user = await _userManager.FindByIdAsync(id);
        if (user is null)
            return NotFound(new { message = "User not found" });

        var token = await _userManager.GeneratePasswordResetTokenAsync(user);
        var result = await _userManager.ResetPasswordAsync(user, token, dto.Password);
        if (!result.Succeeded)
            return BadRequest(LocalAccounts.Error("Password change failed.", result));

        // Also unlocks an account that was locked because of failed logins.
        await _userManager.SetLockoutEndDateAsync(user, null);
        await _userManager.ResetAccessFailedCountAsync(user);

        return NoContent();
    }

    [Authorize(Policy = "AdminOnly")]
    [HttpPut("{id}/role")]
    public async Task<IActionResult> UpdateRole(string id, [FromBody] updateUserRoleDTO dto)
    {
        if (!UserRoles.All.Contains(dto.Role))
            return BadRequest(new { message = "Invalid role" });

        var user = await _userManager.FindByIdAsync(id);
        if (user is null)
            return NotFound(new { message = "User not found" });

        if (user.Id == User.GetUserId() && dto.Role != UserRoles.Admin)
            return BadRequest(new { message = "You cannot remove your own admin role" });

        // Writes the Role column and AspNetUserRoles together, so JWT/BFF and the claims transformation agree.
        var result = await UserRoles.SetRolesAsync(_userManager, user, dto.Role);
        if (!result.Succeeded)
            return BadRequest(new { message = "Role update failed", errors = result.Errors });

        return Ok(new { user.Id, user.Role });
    }
}