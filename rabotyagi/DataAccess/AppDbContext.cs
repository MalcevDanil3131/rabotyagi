using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using rabotyagi.DataAccess.Entities;

namespace rabotyagi.DataAccess;

public class AppDbContext : IdentityDbContext<User, IdentityRole<Guid>, Guid>
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options)
    {
    }

    public DbSet<Address> Addresses
    {
        get; set;
    }
    public DbSet<Order> Orders
    {
        get; set;
    }
    public DbSet<OrderPhoto> OrderPhotos
    {
        get; set;
    }
    public DbSet<OrderPhotoContent> OrderPhotoContents { get; set; }
    public DbSet<PersistedSessionKey> PersistedSessionKeys { get; set; }
    public DbSet<OrderMessage> OrderMessages
    {
        get; set;
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        modelBuilder.Entity<Order>().Property(x => x.Updated).IsConcurrencyToken();
        modelBuilder.Entity<Order>().HasIndex(x => x.Status);
        modelBuilder.Entity<Order>().Property(x => x.PriceAmount).HasPrecision(12, 2);
        modelBuilder.Entity<Order>().Property(x => x.PriceScope).HasMaxLength(2000);
        modelBuilder.Entity<OrderHistoryEvent>().Property(x => x.PriceAmount).HasPrecision(12, 2);
        modelBuilder.Entity<OrderMessage>().HasIndex(x => new { x.OrderId, x.Created });
        modelBuilder.Entity<OrderHistoryEvent>().HasIndex(x => new { x.OrderId, x.OccurredAt, x.Id });
        modelBuilder.Entity<OrderHistoryEvent>().HasOne(x => x.Order).WithMany()
            .HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Restrict);
        modelBuilder.Entity<OrderPhotoContent>().HasKey(x => x.PhotoId);
        modelBuilder.Entity<OrderPhotoContent>().HasOne(x => x.Photo).WithOne()
            .HasForeignKey<OrderPhotoContent>(x => x.PhotoId).OnDelete(DeleteBehavior.Cascade);
    }

    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
    {
        configurationBuilder.Properties<Enum>().HaveConversion<string>();
    }

    public DbSet<OrderHistoryEvent> OrderHistoryEvents { get; set; }
}
