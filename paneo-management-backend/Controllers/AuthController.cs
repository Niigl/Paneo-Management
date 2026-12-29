using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using paneo_management_backend.DB;
using Microsoft.IdentityModel.Tokens;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using paneo_management_backend.DTOs;
using paneo_management_backend.Helpers;
using paneo_management_backend.Model;

namespace paneo_management_backend.Controllers
{
    [ApiController]
    [Route("api/v1/[controller]")]
    public class AuthController : ControllerBase
    {
        private readonly UserManager<ApplicationUser> _userManager;
        private readonly IConfiguration _configuration;

        private readonly ApplicationDbContext _db;

        private readonly SignInManager<ApplicationUser> _signInManager;

        public AuthController(UserManager<ApplicationUser> userManager, IConfiguration configuration,
            ApplicationDbContext db, SignInManager<ApplicationUser> signInManager)
        {
            _signInManager = signInManager;
            _db = db;
            _userManager = userManager;
            _configuration = configuration;
        }

        // Serialises registrations, so two parallel first requests cannot both become admin.
        private static readonly SemaphoreSlim RegisterLock = new(1, 1);

        [AllowAnonymous]
        [HttpGet("registration")]
        public async Task<IActionResult> GetRegistration() =>
            Ok(new { enabled = await RegistrationSettings.IsEnabledAsync(_db) });

        [AllowAnonymous]
        [HttpPost("register")]
        public async Task<IActionResult> Register(RegisterDto dto)
        {
            if (!await RegistrationSettings.IsEnabledAsync(_db))
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Registration is disabled." });

            await RegisterLock.WaitAsync();
            try
            {
                // The very first account of an installation becomes admin: only while there is
                // neither a Keycloak/Entra user nor any local user yet.
                var first = !await _db.ProviderUsers.AnyAsync() && !await _db.Users.AnyAsync();
                var role = first ? UserRoles.Admin : UserRoles.User;

                var result = await LocalAccounts.CreateAsync(_userManager, dto.FullName, dto.Email, dto.Password, role);
                if (!result.Succeeded)
                    return BadRequest(LocalAccounts.Error("User registration failed.", result));

                return Ok(new { message = "User registered successfully", role });
            }
            finally
            {
                RegisterLock.Release();
            }
        }

        [HttpPost("login")]
        public async Task<IActionResult> Login(LoginDto dto)
        {
            var user = await _userManager.FindByEmailAsync(dto.Email);
            if (user == null)
                return Unauthorized(new { message = "Invalid email or password." });

            // Same rules as the web login: failed attempts count and lock the account.
            var check = await _signInManager.CheckPasswordSignInAsync(user, dto.Password, lockoutOnFailure: true);
            if (check.IsLockedOut)
                return Unauthorized(new { message = "User account is locked. Try again later." });
            if (!check.Succeeded)
                return Unauthorized(new { message = "Invalid email or password." });
            var token = await GenerateJwtToken(user);
            return Ok(new
            {
                token,
                expiration = DateTime.UtcNow.AddMinutes(double.Parse(_configuration["Jwt:ExpireMinutes"]!))
            });
        }

        private async Task<string> GenerateJwtToken(ApplicationUser user)
        {
            var jwtSettings = _configuration.GetSection("Jwt");
            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSettings["Key"]!));

            var claims = new List<Claim>
            {
                new Claim(JwtRegisteredClaimNames.Sub, user.Id),
                new Claim(JwtRegisteredClaimNames.Email, user.Email ?? string.Empty),
                new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()),
                new Claim(ClaimTypes.Name, user.FullName ?? string.Empty),
                new Claim("FullName", user.FullName ?? string.Empty)
            };

            var roles = await _userManager.GetRolesAsync(user);
            foreach (var role in roles)
                claims.Add(new Claim(ClaimTypes.Role, role));
            var token = new JwtSecurityToken(
                    issuer: jwtSettings["Issuer"],
                    audience: jwtSettings["Audience"],
                    claims: claims,
                    expires: DateTime.UtcNow.AddMinutes(double.Parse(jwtSettings["ExpireMinutes"]!)),
                    signingCredentials: new SigningCredentials(key, SecurityAlgorithms.HmacSha256)
                );

            return new JwtSecurityTokenHandler().WriteToken(token);

        }
    }
}