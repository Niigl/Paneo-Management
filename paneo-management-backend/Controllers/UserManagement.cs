using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using paneo_management_backend.DB;
using paneo_management_backend.DTOs;

[ApiController]
[Route("api/v1/[controller]")]
public class UsersManagementController : ControllerBase
{
    private readonly ApplicationDbContext _db;

    public UsersManagementController(ApplicationDbContext db) => _db = db;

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
                FullName = u.UserName ?? "",
                Email = u.Email ?? ""

            })
            .ToListAsync();

        var all = localUsers
            .Concat(providerUsers)
            .OrderBy(u => u.FullName)
            .ToList();

        return Ok(all);
    }
}