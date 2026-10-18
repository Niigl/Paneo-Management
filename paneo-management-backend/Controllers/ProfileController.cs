using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using paneo_management_backend.Helpers;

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
    }
}
