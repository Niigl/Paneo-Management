using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace paneo_management_backend.Migrations
{
    /// <inheritdoc />
    public partial class AddScheduleContent : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ContentEndMode",
                table: "Schedules",
                type: "character varying(32)",
                maxLength: 32,
                nullable: false,
                defaultValue: "UntilNextSchedule");

            migrationBuilder.AddColumn<TimeOnly>(
                name: "ContentEndTime",
                table: "Schedules",
                type: "time without time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ContentLayout",
                table: "Schedules",
                type: "character varying(32)",
                maxLength: 32,
                nullable: false,
                defaultValue: "full");

            migrationBuilder.AddColumn<string>(
                name: "ContentTimeZoneId",
                table: "Schedules",
                type: "character varying(64)",
                maxLength: 64,
                nullable: false,
                defaultValue: "Europe/Vienna");

            migrationBuilder.CreateTable(
                name: "ScheduleZones",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    ScheduleId = table.Column<int>(type: "integer", nullable: false),
                    Index = table.Column<int>(type: "integer", nullable: false),
                    X = table.Column<float>(type: "real", nullable: false),
                    Y = table.Column<float>(type: "real", nullable: false),
                    Width = table.Column<float>(type: "real", nullable: false),
                    Height = table.Column<float>(type: "real", nullable: false),
                    Mode = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ScheduleZones", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ScheduleZones_Schedules_ScheduleId",
                        column: x => x.ScheduleId,
                        principalTable: "Schedules",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "ScheduleZoneItems",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    ZoneId = table.Column<int>(type: "integer", nullable: false),
                    Order = table.Column<int>(type: "integer", nullable: false),
                    FileKey = table.Column<string>(type: "character varying(1024)", maxLength: 1024, nullable: false),
                    DurationSeconds = table.Column<int>(type: "integer", nullable: true),
                    Fit = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    PdfPageSeconds = table.Column<int>(type: "integer", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ScheduleZoneItems", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ScheduleZoneItems_ScheduleZones_ZoneId",
                        column: x => x.ZoneId,
                        principalTable: "ScheduleZones",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ScheduleZoneItems_FileKey",
                table: "ScheduleZoneItems",
                column: "FileKey");

            migrationBuilder.CreateIndex(
                name: "IX_ScheduleZoneItems_ZoneId_Order",
                table: "ScheduleZoneItems",
                columns: new[] { "ZoneId", "Order" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ScheduleZones_ScheduleId_Index",
                table: "ScheduleZones",
                columns: new[] { "ScheduleId", "Index" },
                unique: true);

            // Existing file lists become one full-screen zone: one file = Single, several = Slideshow
            // (10 s per image/PDF, videos play to the end). Files a device cannot show are left out.
            migrationBuilder.Sql(@"
INSERT INTO ""ScheduleZones"" (""ScheduleId"", ""Index"", ""X"", ""Y"", ""Width"", ""Height"", ""Mode"")
SELECT f.""ScheduleId"", 0, 0, 0, 100, 100,
       CASE WHEN COUNT(*) = 1 THEN 'Single' ELSE 'Slideshow' END
FROM ""ScheduleFiles"" f
WHERE lower(f.""FileKey"") ~ '\.(png|jpe?g|gif|webp|bmp|mp4|webm|mov|mkv|avi|pdf)$'
GROUP BY f.""ScheduleId"";

INSERT INTO ""ScheduleZoneItems"" (""ZoneId"", ""Order"", ""FileKey"", ""DurationSeconds"", ""Fit"", ""PdfPageSeconds"")
SELECT z.""Id"",
       ROW_NUMBER() OVER (PARTITION BY f.""ScheduleId"" ORDER BY f.""FileKey"") - 1,
       f.""FileKey"",
       CASE WHEN z.""Mode"" = 'Slideshow' AND lower(f.""FileKey"") !~ '\.(mp4|webm|mov|mkv|avi)$' THEN 10 END,
       'Contain',
       NULL
FROM ""ScheduleFiles"" f
JOIN ""ScheduleZones"" z ON z.""ScheduleId"" = f.""ScheduleId"" AND z.""Index"" = 0
WHERE lower(f.""FileKey"") ~ '\.(png|jpe?g|gif|webp|bmp|mp4|webm|mov|mkv|avi|pdf)$';
");

            migrationBuilder.DropTable(
                name: "ScheduleFiles");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ScheduleFiles",
                columns: table => new
                {
                    ScheduleId = table.Column<int>(type: "integer", nullable: false),
                    FileKey = table.Column<string>(type: "character varying(1024)", maxLength: 1024, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ScheduleFiles", x => new { x.ScheduleId, x.FileKey });
                    table.ForeignKey(
                        name: "FK_ScheduleFiles_Schedules_ScheduleId",
                        column: x => x.ScheduleId,
                        principalTable: "Schedules",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.Sql(@"
INSERT INTO ""ScheduleFiles"" (""ScheduleId"", ""FileKey"")
SELECT DISTINCT z.""ScheduleId"", i.""FileKey""
FROM ""ScheduleZoneItems"" i
JOIN ""ScheduleZones"" z ON z.""Id"" = i.""ZoneId"";
");

            migrationBuilder.DropTable(
                name: "ScheduleZoneItems");

            migrationBuilder.DropTable(
                name: "ScheduleZones");

            migrationBuilder.DropColumn(
                name: "ContentEndMode",
                table: "Schedules");

            migrationBuilder.DropColumn(
                name: "ContentEndTime",
                table: "Schedules");

            migrationBuilder.DropColumn(
                name: "ContentLayout",
                table: "Schedules");

            migrationBuilder.DropColumn(
                name: "ContentTimeZoneId",
                table: "Schedules");
        }
    }
}
