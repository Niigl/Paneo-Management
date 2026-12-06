using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace paneo_management_backend.Migrations
{
    /// <inheritdoc />
    public partial class AddPreviousCertThumbprint : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "PreviousCertThumbprint",
                table: "Workers",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PreviousCertThumbprint",
                table: "Devices",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "PreviousCertThumbprint",
                table: "Workers");

            migrationBuilder.DropColumn(
                name: "PreviousCertThumbprint",
                table: "Devices");
        }
    }
}
