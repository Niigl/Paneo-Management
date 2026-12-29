using System.Text;
using System.Text.Json;
using Amazon.Auth.AccessControlPolicy;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using paneo_management_backend.DB;
using paneo_management_backend.DTOs;
using paneo_management_backend.Helpers;

namespace paneo_management_backend.Controllers
{
    [ApiController]
    [Route("api/v1/[controller]")]
    public class SystemController : ControllerBase
    {
        private readonly HttpClient _httpClient;

        private readonly IConfiguration _configuration;

        public SystemController(HttpClient httpClient, IConfiguration configuration)
        {
            _httpClient = httpClient;
            _configuration = configuration;
        }

        [Authorize(Policy = "AdminOnly")]
        [HttpPut("registration")]
        public async Task<IActionResult> SetRegistration([FromBody] registrationSettingDto dto,
            [FromServices] ApplicationDbContext db)
        {
            await RegistrationSettings.SetEnabledAsync(db, dto.Enabled);
            return NoContent();
        }

        [Authorize(Policy = "AdminOnly")]
        [HttpGet("health")]
        public async Task<ActionResult> GetHealth()
        {
            var baoApiHealth = _configuration["Health:OpenBAO"];
            var postGreHealth = _configuration["Health:PostGreSQL"];
            var garageHealth = _configuration["Health:Garage S3"];

            StringBuilder sb = new StringBuilder();

            var services = new (string Name, string Url)[]
            {
                ("OpenBao", baoApiHealth!),
                ("PostGreSQL", postGreHealth!),
                ("Garage S3", garageHealth!)
            };

            foreach (var service in services)
            {
                if (string.IsNullOrWhiteSpace(service.Url)) continue;

                try
                {
                    HttpResponseMessage response = await _httpClient.GetAsync(service.Url);
                    string data = await response.Content.ReadAsStringAsync();

                    if (service.Name == "Garage S3")
                    {
                        data = JsonSerializer.Serialize(new
                        {
                            status = response.IsSuccessStatusCode ? "healthy" : "unhealthy",
                            message = data.Trim()
                        });
                    }

                    sb.Append($"{service.Name}: {(int)response.StatusCode} {data}");
                    sb.Append(", ");
                }
                catch (HttpRequestException) 
                { 
                    sb.Append($"{service.Name}: Offline, ");
                }
                
            }

            string result = sb.ToString().TrimEnd(',', ' ');

            return Ok(result);

        }

    }
}
