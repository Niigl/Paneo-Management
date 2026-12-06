using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VaultSharp;

namespace paneo_management_backend.Controllers
{
    [ApiController]
    [Route("api/v1/[controller]")]
    public class VaultController : ControllerBase
    {
        private readonly IVaultClient _vault;
        private readonly string _mount;

        public VaultController(IVaultClient vault, IConfiguration configuration)
        {
            _vault = vault;
            _mount = configuration["Vault:Mount"] ?? "kv";
        }

        [Authorize(Policy = "AdminOnly")]
        [HttpGet("paths")]
        public async Task<IActionResult> GetPaths()
        {
            var paths = new List<string>();
            await CollectPaths("", paths);
            return Ok(paths);
        }

        [Authorize(Policy = "AdminOnly")]
        [HttpGet]
        public async Task<IActionResult> GetAll()
        {
            var paths = new List<string>();
            await CollectPaths("", paths);

            var result = new Dictionary<string, IDictionary<string, object>>();
            foreach (var path in paths)
            {
                var secret = await _vault.V1.Secrets.KeyValue.V2
                    .ReadSecretAsync(path: path, mountPoint: _mount);
                result[path] = secret.Data.Data;
            }
            return Ok(result);
        }

        [Authorize(Policy = "AdminOnly")]
        [HttpGet("{*path}")]
        public async Task<IActionResult> GetOne(string path)
        {
            var secret = await _vault.V1.Secrets.KeyValue.V2
                .ReadSecretAsync(path: path, mountPoint: _mount);
            return Ok(secret.Data.Data);
        }

        private async Task CollectPaths(string prefix, List<string> acc)
        {
            var list = await _vault.V1.Secrets.KeyValue.V2
                .ReadSecretPathsAsync(path: prefix, mountPoint: _mount);

            foreach (var key in list.Data.Keys)
            {
                if (key.EndsWith('/'))
                    await CollectPaths(prefix + key, acc);
                else
                    acc.Add(prefix + key);
            }
        }
    }
}
