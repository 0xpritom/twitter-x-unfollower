Add-Type -AssemblyName System.Drawing
$srcPath = "d:\Anti_gravity_Workspace\TwitterUnfollower\icons\icon.jpg"
$dstPath = "d:\Anti_gravity_Workspace\TwitterUnfollower\icons\icon_cropped.png"

$img = [System.Drawing.Image]::FromFile($srcPath)
# Crop the middle 70% of the image to remove the white border and make the logo larger
$cropSize = [int]($img.Width * 0.70)
$cropX = [int](($img.Width - $cropSize) / 2)
$cropY = [int](($img.Height - $cropSize) / 2)

$bmp = New-Object System.Drawing.Bitmap($cropSize, $cropSize)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.Clear([System.Drawing.Color]::Transparent)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic

# Create Rounded Rectangle Path for squircle
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$radius = [int]($cropSize * 0.22) # smooth corner
$rect = New-Object System.Drawing.Rectangle(0, 0, $cropSize, $cropSize)

$path.AddArc($rect.X, $rect.Y, $radius, $radius, 180, 90)
$path.AddArc($rect.Right - $radius, $rect.Y, $radius, $radius, 270, 90)
$path.AddArc($rect.Right - $radius, $rect.Bottom - $radius, $radius, $radius, 0, 90)
$path.AddArc($rect.X, $rect.Bottom - $radius, $radius, $radius, 90, 90)
$path.CloseFigure()

$g.SetClip($path)
# Draw the cropped portion of the original image
$g.DrawImage($img, $rect, $cropX, $cropY, $cropSize, $cropSize, [System.Drawing.GraphicsUnit]::Pixel)

$img.Dispose()
$bmp.Save($dstPath, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
$g.Dispose()

# Overwrite the actual extension icon
Copy-Item $dstPath "d:\Anti_gravity_Workspace\TwitterUnfollower\icons\icon.png" -Force
