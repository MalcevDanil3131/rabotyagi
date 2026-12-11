namespace rabotyagi.DataAccess.Entities;

public sealed class OrderPhotoContent
{
    public Guid PhotoId { get; set; }
    public OrderPhoto Photo { get; set; } = null!;
    public byte[] Bytes { get; set; } = [];
}
