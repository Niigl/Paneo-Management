using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using paneo_management_backend.DTOs;
using System.Net;
using VaultSharp;
using VaultSharp.Core;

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
            try
            {
                var secret = await _vault.V1.Secrets.KeyValue.V2
                    .ReadSecretAsync(path: path, mountPoint: _mount);
                return Ok(secret.Data.Data);
            }
            catch (VaultApiException ex) when (ex.HttpStatusCode == HttpStatusCode.NotFound)
            {
                return NotFound();
            }
        }

        [Authorize(Policy = "AdminOnly")]
        [HttpPost]
        public async Task<IActionResult> Create([FromBody] VaultDTORequest req)
        {
            if (string.IsNullOrWhiteSpace(req.Path) || req.Data.Count == 0)
                return BadRequest("Path und Data sind erforderlich.");

            await _vault.V1.Secrets.KeyValue.V2.WriteSecretAsync(
                path: req.Path.Trim('/'),
                data: req.Data,
                mountPoint: _mount);

            return Created($"api/v1/vault/{req.Path.Trim('/')}", null);
        }

        [Authorize(Policy = "AdminOnly")]
        [HttpPut("{*path}")]
        public async Task<IActionResult> Update(string path, [FromBody] VaultUpdateDTORequest req)
        {
            if (req.Data.Count == 0)
                return BadRequest("Data ist erforderlich.");

            try
            {
                await _vault.V1.Secrets.KeyValue.V2
                    .ReadSecretAsync(path: path, mountPoint: _mount);
            }
            catch (VaultApiException ex) when (ex.HttpStatusCode == HttpStatusCode.NotFound)
            {
                return NotFound();
            }

            await _vault.V1.Secrets.KeyValue.V2
                .WriteSecretAsync(path: path, data: req.Data, mountPoint: _mount);
            return NoContent();
        }

        [Authorize(Policy = "AdminOnly")]
        [HttpPatch("{*path}")]
        public async Task<IActionResult> Patch(string path, [FromBody] VaultUpdateDTORequest req)
        {
            if (req.Data.Count == 0)
                return BadRequest("Data ist erforderlich.");

            try
            {
                var existing = await _vault.V1.Secrets.KeyValue.V2
                    .ReadSecretAsync(path: path, mountPoint: _mount);

                var merged = new Dictionary<string, object>(existing.Data.Data);
                foreach (var kv in req.Data)
                    merged[kv.Key] = kv.Value;

                await _vault.V1.Secrets.KeyValue.V2
                    .WriteSecretAsync(path: path, data: merged, mountPoint: _mount);

                return NoContent();
            }
            catch (VaultApiException ex) when (ex.HttpStatusCode == HttpStatusCode.NotFound)
            {
                return NotFound();
            }
        }

        [Authorize(Policy = "AdminOnly")]
        [HttpDelete("{*path}")]
        public async Task<IActionResult> Delete(string path, [FromQuery] bool permanent = true)
        {
            try
            {
                if (permanent)
                    await _vault.V1.Secrets.KeyValue.V2
                        .DeleteMetadataAsync(path: path, mountPoint: _mount);
                else
                    await _vault.V1.Secrets.KeyValue.V2
                        .DeleteSecretAsync(path: path, mountPoint: _mount);

                return NoContent();
            }
            catch (VaultApiException ex) when (ex.HttpStatusCode == HttpStatusCode.NotFound)
            {
                return NotFound();
            }
        }

        private async Task CollectPaths(string prefix, List<string> acc)
        {
            IEnumerable<string> keys;
            try
            {
                var list = await _vault.V1.Secrets.KeyValue.V2
                    .ReadSecretPathsAsync(path: prefix, mountPoint: _mount);
                keys = list.Data.Keys;
            }
            catch (VaultApiException ex) when (ex.HttpStatusCode == HttpStatusCode.NotFound)
            {
                return;
            }

            foreach (var key in keys)
            {
                if (key.EndsWith('/'))
                    await CollectPaths(prefix + key, acc);
                else
                    acc.Add(prefix + key);
            }
        }
    }
}
