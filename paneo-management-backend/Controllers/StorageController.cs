using System.Net;
using System.Text.RegularExpressions;
using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using paneo_management_backend.DB;

namespace paneo_management_backend.Controllers
{
    [ApiController]
    [Route("/api/v1/[controller]")]

    public partial class StorageController : ControllerBase
    {
        private readonly IAmazonS3 _s3;
        private readonly string _bucket;

        private readonly ApplicationDbContext _db;

        public StorageController(IAmazonS3 s3, IConfiguration config, ApplicationDbContext db)
        {
            _s3 = s3;
            _bucket = config["S3:BucketName"]
                      ?? throw new InvalidOperationException("S3:BucketName fehlt");
            _db = db;
        }

        [HttpGet]
        [Authorize(Policy = "User")]
        [Route("collectFiles")]
        public async Task<IActionResult> GetAll(CancellationToken ct)
        {
            var files = new List<object>();
            var request = new ListObjectsV2Request { BucketName = _bucket };
            ListObjectsV2Response response;

            do
            {
                response = await _s3.ListObjectsV2Async(request, ct);

                foreach (var o in response.S3Objects ?? new List<S3Object>())
                {
                    files.Add(new
                    {
                        key = o.Key,
                        size = o.Size ?? 0,
                        lastModified = o.LastModified
                    });
                }

                request.ContinuationToken = response.NextContinuationToken;
            } while (response.IsTruncated == true);

            return Ok(files);
        }

        // Streams a file through the BFF (session cookie, S3 stays internal) for <img>/<video>/<audio>.
        // A single "Range: bytes=x-y" header is forwarded to S3, so videos can seek without loading everything.
        [HttpGet]
        [Authorize(Policy = "User")]
        [Route("view/{**key}")]
        public async Task ViewFile(string key, CancellationToken ct)
        {
            var request = new GetObjectRequest { BucketName = _bucket, Key = key };

            var range = Request.Headers.Range.ToString();
            var isRange = SingleByteRange().IsMatch(range);
            if (isRange)
                request.ByteRange = new ByteRange(range);

            GetObjectResponse obj;
            try
            {
                obj = await _s3.GetObjectAsync(request, ct);
            }
            catch (AmazonS3Exception ex) when (ex.StatusCode == HttpStatusCode.NotFound)
            {
                Response.StatusCode = StatusCodes.Status404NotFound;
                return;
            }
            catch (AmazonS3Exception ex) when (ex.StatusCode == HttpStatusCode.RequestedRangeNotSatisfiable)
            {
                Response.StatusCode = StatusCodes.Status416RangeNotSatisfiable;
                return;
            }

            using (obj)
            {
                var contentType = obj.Headers.ContentType ?? "application/octet-stream";

                // Uploaded content is untrusted: only media is shown inline. Everything else (HTML, SVG, ...)
                // is a download and sandboxed, so it can never run script on this origin.
                var inline = (contentType.StartsWith("image/") && !contentType.StartsWith("image/svg"))
                             || contentType.StartsWith("video/")
                             || contentType.StartsWith("audio/");

                Response.StatusCode = isRange ? StatusCodes.Status206PartialContent : StatusCodes.Status200OK;
                Response.ContentType = contentType;
                Response.ContentLength = obj.ContentLength;
                Response.Headers.AcceptRanges = "bytes";
                if (isRange && !string.IsNullOrEmpty(obj.ContentRange))
                    Response.Headers.ContentRange = obj.ContentRange;
                Response.Headers.ContentDisposition = inline ? "inline" : "attachment";
                Response.Headers.XContentTypeOptions = "nosniff";
                Response.Headers.ContentSecurityPolicy = "default-src 'none'; sandbox";
                Response.Headers.CacheControl = "private, max-age=300";

                await obj.ResponseStream.CopyToAsync(Response.Body, ct);
            }
        }

        [GeneratedRegex(@"^bytes=\d*-\d*$")]
        private static partial Regex SingleByteRange();

        [HttpPost]
        [Authorize(Policy = "SchedulerOnly")]
        [Route("upload")]
        [RequestSizeLimit(100_000_000)]
        public async Task<IActionResult> UploadFile(IFormFile file, CancellationToken ct)
        {
            if (file is null || file.Length == 0)
                return BadRequest("Keine Datei übergeben.");

            var key = Path.GetFileName(file.FileName);

            if (string.IsNullOrWhiteSpace(key))
                return BadRequest("Ungültiger Dateiname.");

            if (await ExistsAsync(key, ct))
                return Conflict($"Eine Datei mit dem Namen '{key}' existiert bereits.");

            await using var stream = file.OpenReadStream();

            var request = new PutObjectRequest
            {
                BucketName = _bucket,
                Key = key,
                InputStream = stream,
                ContentType = file.ContentType,
                UseChunkEncoding = false
            };

            request.Metadata.Add("original-name", file.FileName);

            await _s3.PutObjectAsync(request, ct);

            return Ok(new { key, originalName = file.FileName, size = file.Length });
        }

        [HttpDelete]
        [Authorize(Policy = "SchedulerOnly")]
        [Route("delete/{**key}")]
        public async Task<IActionResult> DeleteFile(string key, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(key))
                return BadRequest("Key fehlt.");

            if (!await ExistsAsync(key, ct))
                return NotFound();

            if (await _db.ScheduleZoneItems.AnyAsync(i => i.FileKey == key, ct))
                return Conflict("Die Datei ist noch einem Schedule zugewiesen.");

            await _s3.DeleteObjectAsync(new DeleteObjectRequest
            {
                BucketName = _bucket,
                Key = key
            }, ct);

            return NoContent();
        }

        [HttpPut]
        [Authorize(Policy = "SchedulerOnly")]
        [RequestSizeLimit(100_000_000)]
        [Route("update/{**key}")]
        public async Task<IActionResult> ReplaceFile(string key, IFormFile file, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(key))
                return BadRequest("Key fehlt.");

            if (file is null || file.Length == 0)
                return BadRequest("Keine Datei übergeben.");

            if (!await ExistsAsync(key, ct))
                return NotFound();

            await using var stream = file.OpenReadStream();

            await _s3.PutObjectAsync(new PutObjectRequest
            {
                BucketName = _bucket,
                Key = key,
                InputStream = stream,
                ContentType = file.ContentType,
                UseChunkEncoding = false
            }, ct);

            return Ok(new { key, size = file.Length });
        }

        // S3 cannot rename: copy to the new key, point the schedules to it, then delete the old object.
        // The folder and the extension stay (the extension decides how a device shows the file).
        [HttpPost]
        [Authorize(Policy = "SchedulerOnly")]
        [Route("rename/{**key}")]
        public async Task<IActionResult> RenameFile(string key, RenameFileDto dto, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(key))
                return BadRequest("Key fehlt.");

            var name = dto.NewName?.Trim() ?? string.Empty;
            if (name.Length is 0 or > 200 || name is "." or ".."
                || name.Contains('/') || name.Contains('\\') || name.Any(char.IsControl))
                return BadRequest("Ungültiger Dateiname.");

            var extension = Path.GetExtension(key);
            if (!string.Equals(Path.GetExtension(name), extension, StringComparison.OrdinalIgnoreCase)
                || name.Length == extension.Length)
                return BadRequest($"Die Dateiendung „{extension}“ muss erhalten bleiben.");

            var newKey = key[..(key.LastIndexOf('/') + 1)] + name;

            if (!await ExistsAsync(key, ct))
                return NotFound();
            if (newKey == key)
                return Ok(new { key });
            if (await ExistsAsync(newKey, ct))
                return Conflict($"Eine Datei mit dem Namen '{name}' existiert bereits.");

            // Content type and metadata are copied along.
            await _s3.CopyObjectAsync(new CopyObjectRequest
            {
                SourceBucket = _bucket,
                SourceKey = key,
                DestinationBucket = _bucket,
                DestinationKey = newKey
            }, ct);

            try
            {
                await _db.ScheduleZoneItems
                    .Where(i => i.FileKey == key)
                    .ExecuteUpdateAsync(s => s.SetProperty(i => i.FileKey, newKey), ct);
            }
            catch
            {
                // The schedules still use the old name: remove the copy again.
                await _s3.DeleteObjectAsync(_bucket, newKey, CancellationToken.None);
                throw;
            }

            // From here on the new name is in use, so finish even if the client went away.
            await _s3.DeleteObjectAsync(_bucket, key, CancellationToken.None);

            return Ok(new { key = newKey });
        }

        public sealed record RenameFileDto(string? NewName);

        private async Task<bool> ExistsAsync(string key, CancellationToken ct)
        {
            try
            {
                await _s3.GetObjectMetadataAsync(_bucket, key, ct);
                return true;
            }
            catch (AmazonS3Exception ex) when (ex.StatusCode == System.Net.HttpStatusCode.NotFound)
            {
                return false;
            }
        }
    }
}
