using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Google.Protobuf;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Paneo.Session.V1;
using paneo_management_backend.DB;
using paneo_management_backend.DTOs;
using paneo_management_backend.Grpc;
using paneo_management_backend.Model;
using paneo_management_backend.Services;

namespace paneo_management_backend.Controllers
{
    /// <summary>
    /// WebSocket for the management of a Linux device (root shell, updates, services).
    /// Binary messages are terminal input/output, text messages are JSON control messages.
    /// </summary>
    [ApiController]
    [Route("/api/v1/DeviceManager")]
    public class DeviceSessionController : ControllerBase
    {
        private static readonly HashSet<string> Kinds = new(StringComparer.Ordinal) { "terminal", "updates", "upgrade", "services", "service-action" };
        private static readonly HashSet<string> Actions = new(StringComparer.Ordinal) { "start", "stop", "restart" };
        private static readonly TimeSpan OpenTimeout = TimeSpan.FromSeconds(20);
        private const int MaxControlLength = 4096;

        private readonly ApplicationDbContext _db;
        private readonly DeviceSessions _sessions;
        private readonly IHostApplicationLifetime _lifetime;
        private readonly ILogger<DeviceSessionController> _log;

        public DeviceSessionController(ApplicationDbContext db, DeviceSessions sessions,
            IHostApplicationLifetime lifetime, ILogger<DeviceSessionController> log)
        {
            _db = db;
            _sessions = sessions;
            _lifetime = lifetime;
            _log = log;
        }

        [Authorize(Policy = "AdminOnly")]
        [HttpGet("{id:int}/session")]
        public async Task<IActionResult> Session(int id, [FromQuery] string kind, [FromQuery] int cols = 80, [FromQuery] int rows = 24,
            [FromQuery] string service = "", [FromQuery] string action = "")
        {
            if (!HttpContext.WebSockets.IsWebSocketRequest)
                return BadRequest("WebSocket erforderlich.");
            // Browsers send the session cookie along with WebSockets of any site and there is no
            // CORS for them: only our own origin may open one.
            if (!IsOwnOrigin())
                return StatusCode(StatusCodes.Status403Forbidden);
            if (!Kinds.Contains(kind))
                return BadRequest("Unbekannte Aktion.");
            // Which services exist is decided by the device, here only the shape is checked.
            if (kind == "service-action"
                    ? !Actions.Contains(action) || !Regex.IsMatch(service, @"^[A-Za-z0-9@_.\-]{1,100}\z")
                    : service.Length > 0 || action.Length > 0)
                return BadRequest("Ungültiger Service.");

            var device = await _db.Devices.AsNoTracking().SingleOrDefaultAsync(d => d.Id == id);
            if (device is null) return NotFound();

            using var socket = await HttpContext.WebSockets.AcceptWebSocketAsync();
            using var stop = CancellationTokenSource.CreateLinkedTokenSource(
                HttpContext.RequestAborted, _lifetime.ApplicationStopping);

            // Errors are sent over the socket, the browser cannot read the body of a failed upgrade.
            if (device.Status != DeviceStatus.Registered || !DeviceManagerDefaults.IsLinux(device.DeviceOS))
                return await FailAsync(socket, "Nur für verbundene Linux-Geräte verfügbar.", stop.Token);

            using var session = device.WorkerId is { } workerId
                ? _sessions.Open(workerId, device.Id, kind, Math.Clamp(cols, 1, 1000), Math.Clamp(rows, 1, 1000), service, action)
                : null;
            if (session is null)
                return await FailAsync(socket, "Der Worker des Geräts ist nicht verbunden oder zu alt.", stop.Token);

            using var revoked = session.Revoked.Token.Register(stop.Cancel);
            SessionRelay relay;
            try
            {
                relay = await session.Relay.Task.WaitAsync(OpenTimeout, stop.Token);
            }
            catch (TimeoutException)
            {
                return await FailAsync(socket, "Das Gerät antwortet nicht.", stop.Token);
            }

            // Input only goes to a stream on which the device proved its current certificate.
            var verified = relay.CertThumbprint.Length > 0 && WorkerCertificateAuth.ThumbprintMatches(
                device.CertThumbprint, device.PreviousCertThumbprint, relay.CertThumbprint, out _);
            if (relay.CertThumbprint.Length > 0 && !verified)
                return await FailAsync(socket, "Das Zertifikat des Geräts ist ungültig.", stop.Token);

            _log.LogInformation("{User} opened a {Kind} session on device {DeviceId} ({DeviceName}) {Action} {Service}",
                User.Identity?.Name, kind, device.Id, device.DeviceName, action, service);

            var input = ReadBrowserAsync(socket, relay, verified, stop.Token);
            var output = WriteBrowserAsync(socket, relay, stop.Token);
            try
            {
                if (await Task.WhenAny(input, output) == output && !stop.IsCancellationRequested)
                {
                    // The device is done: close and wait for the answer of the browser.
                    await socket.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, null, stop.Token);
                    await Task.WhenAny(input, Task.Delay(TimeSpan.FromSeconds(5), stop.Token));
                }
            }
            catch (Exception ex) when (ex is WebSocketException or OperationCanceledException)
            {
                // Browser already gone.
            }
            finally
            {
                // Ends the gRPC call of the worker, which ends the session on the device.
                await stop.CancelAsync();
                relay.Done.TrySetResult();
                await Task.WhenAll(Observe(input), Observe(output));
                _log.LogInformation("{Kind} session on device {DeviceId} closed", kind, device.Id);
            }

            return new EmptyResult();
        }

        private bool IsOwnOrigin() =>
            Uri.TryCreate(Request.Headers.Origin.ToString(), UriKind.Absolute, out var origin)
            && string.Equals(origin.Authority, Request.Host.Value, StringComparison.OrdinalIgnoreCase);

        private static async Task ReadBrowserAsync(WebSocket socket, SessionRelay relay, bool forward, CancellationToken ct)
        {
            var buffer = new byte[16 * 1024];
            var control = new MemoryStream();
            while (true)
            {
                var message = await socket.ReceiveAsync(buffer.AsMemory(), ct);
                if (message.MessageType == WebSocketMessageType.Close)
                    return;

                if (message.MessageType == WebSocketMessageType.Binary)
                {
                    if (forward)
                        await relay.ToDevice.WriteAsync(new SessionFrame { Data = ByteString.CopyFrom(buffer, 0, message.Count) }, ct);
                    continue;
                }

                if (control.Length + message.Count > MaxControlLength)
                    return;
                control.Write(buffer, 0, message.Count);
                if (!message.EndOfMessage)
                    continue;
                if (forward)
                    await relay.ToDevice.WriteAsync(new SessionFrame { Control = Encoding.UTF8.GetString(control.ToArray()) }, ct);
                control.SetLength(0);
            }
        }

        private static async Task WriteBrowserAsync(WebSocket socket, SessionRelay relay, CancellationToken ct)
        {
            while (await relay.FromDevice.MoveNext(ct))
            {
                var frame = relay.FromDevice.Current;
                if (!frame.Data.IsEmpty)
                    await socket.SendAsync(frame.Data.Memory, WebSocketMessageType.Binary, true, ct);
                if (frame.Control.Length > 0)
                    await socket.SendAsync(Encoding.UTF8.GetBytes(frame.Control).AsMemory(), WebSocketMessageType.Text, true, ct);
            }
        }

        /// <summary>Both directions end with an error when the other side disappears.</summary>
        private static async Task Observe(Task task)
        {
            try { await task; }
            catch (Exception) { }
        }

        private static async Task<IActionResult> FailAsync(WebSocket socket, string message, CancellationToken ct)
        {
            var json = JsonSerializer.SerializeToUtf8Bytes(new { type = "error", message });
            await socket.SendAsync(json.AsMemory(), WebSocketMessageType.Text, true, ct);
            await socket.CloseAsync(WebSocketCloseStatus.NormalClosure, null, ct);
            return new EmptyResult();
        }
    }
}
