"""Generate the Windows app icon (dev-time utility, not needed at runtime)."""

from PIL import Image, ImageDraw, ImageFont

SIZE = 512
image = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
draw = ImageDraw.Draw(image)

# Dark rounded square with a warm accent edge.
draw.rounded_rectangle((0, 0, SIZE, SIZE), radius=104, fill=(9, 9, 14, 255))
for i in range(46):
    alpha = int(3 + i * 0.9)
    draw.rounded_rectangle(
        (i, i, SIZE - i, SIZE - i), radius=104 - i // 2, outline=(241, 115, 133, alpha), width=1
    )

# Slanted accent bar.
draw.polygon([(92, 360), (176, 96), (222, 96), (138, 360)], fill=(241, 115, 133, 255))

# Monogram.
font = None
for path in (
    r"C:\Windows\Fonts\bahnschrift.ttf",
    r"C:\Windows\Fonts\seguisb.ttf",
    r"C:\Windows\Fonts\arialbd.ttf",
):
    try:
        font = ImageFont.truetype(path, 214)
        break
    except OSError:
        continue
if font is None:
    font = ImageFont.load_default()

text = "WC"
box = draw.textbbox((0, 0), text, font=font)
width = box[2] - box[0]
height = box[3] - box[1]
draw.text(
    (SIZE / 2 - width / 2 + 26, SIZE / 2 - height / 2 - box[1] + 8),
    text,
    font=font,
    fill=(244, 241, 236, 255),
)

image.save("public/media/icon.png")
image.save(
    "public/media/icon.ico",
    sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
)
print("wrote public/media/icon.png and icon.ico")
