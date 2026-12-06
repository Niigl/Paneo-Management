using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace paneo_management_backend.Migrations
{
    /// <inheritdoc />
    public partial class AddDeviceRegistration : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "AgentVersion",
                table: "Devices",
                type: "character varying(50)",
                maxLength: 50,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ApprovedAt",
                table: "Devices",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ApprovedBy",
                table: "Devices",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "CertNotAfter",
                table: "Devices",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CertPem",
                table: "Devices",
                type: "character varying(8192)",
                maxLength: 8192,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CertSerial",
                table: "Devices",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CertThumbprint",
                table: "Devices",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<float>(
                name: "CpuUsagePercent",
                table: "Devices",
                type: "real",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CsrPem",
                table: "Devices",
                type: "character varying(4096)",
                maxLength: 4096,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DeviceIp",
                table: "Devices",
                type: "character varying(45)",
                maxLength: 45,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ExpiresAt",
                table: "Devices",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Fingerprint",
                table: "Devices",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Hostname",
                table: "Devices",
                type: "character varying(255)",
                maxLength: 255,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "KernelVersion",
                table: "Devices",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "MemoryTotalBytes",
                table: "Devices",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "MemoryUsedBytes",
                table: "Devices",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<byte[]>(
                name: "PollSecretHash",
                table: "Devices",
                type: "bytea",
                maxLength: 32,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "RegisteredAt",
                table: "Devices",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "RejectAt",
                table: "Devices",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RejectReason",
                table: "Devices",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "RequestId",
                table: "Devices",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Status",
                table: "Devices",
                type: "character varying(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "Manual");

            migrationBuilder.AddColumn<long>(
                name: "UptimeSeconds",
                table: "Devices",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "WorkerId",
                table: "Devices",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<uint>(
                name: "xmin",
                table: "Devices",
                type: "xid",
                rowVersion: true,
                nullable: false,
                defaultValue: 0u);

            migrationBuilder.CreateIndex(
                name: "IX_Devices_CertThumbprint",
                table: "Devices",
                column: "CertThumbprint",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Devices_ExpiresAt",
                table: "Devices",
                column: "ExpiresAt");

            migrationBuilder.CreateIndex(
                name: "IX_Devices_RequestId",
                table: "Devices",
                column: "RequestId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Devices_Status",
                table: "Devices",
                column: "Status");

            migrationBuilder.CreateIndex(
                name: "IX_Devices_WorkerId",
                table: "Devices",
                column: "WorkerId");

            migrationBuilder.AddForeignKey(
                name: "FK_Devices_Workers_WorkerId",
                table: "Devices",
                column: "WorkerId",
                principalTable: "Workers",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Devices_Workers_WorkerId",
                table: "Devices");

            migrationBuilder.DropIndex(
                name: "IX_Devices_CertThumbprint",
                table: "Devices");

            migrationBuilder.DropIndex(
                name: "IX_Devices_ExpiresAt",
                table: "Devices");

            migrationBuilder.DropIndex(
                name: "IX_Devices_RequestId",
                table: "Devices");

            migrationBuilder.DropIndex(
                name: "IX_Devices_Status",
                table: "Devices");

            migrationBuilder.DropIndex(
                name: "IX_Devices_WorkerId",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "AgentVersion",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "ApprovedAt",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "ApprovedBy",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "CertNotAfter",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "CertPem",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "CertSerial",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "CertThumbprint",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "CpuUsagePercent",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "CsrPem",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "DeviceIp",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "ExpiresAt",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "Fingerprint",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "Hostname",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "KernelVersion",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "MemoryTotalBytes",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "MemoryUsedBytes",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "PollSecretHash",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "RegisteredAt",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "RejectAt",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "RejectReason",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "RequestId",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "Status",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "UptimeSeconds",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "WorkerId",
                table: "Devices");

            migrationBuilder.DropColumn(
                name: "xmin",
                table: "Devices");
        }
    }
}
