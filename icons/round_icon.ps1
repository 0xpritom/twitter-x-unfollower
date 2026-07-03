Add-Type -AssemblyName System.Drawing
$srcPath = "d:\Anti_gravity_Workspace\TwitterUnfollower\icons\icon.png"
$dstPath = "d:\Anti_gravity_Workspace\TwitterUnfollower\icons\icon_rounded.png"

$img = [System.Drawing.Image]::FromFile($srcPath)
$bmp = New-Object System.Drawing.Bitmap($img.Width, $img.Height)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.Clear([System.Drawing.Color]::Transparent)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias

# Create Rounded Rectangle Path
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$radius = [int]($img.Width * 0.25) # 25% corner radius for a nice squircle
$rect = New-Object System.Drawing.Rectangle(0, 0, $img.Width, $img.Height)

$path.AddArc($rect.X, $rect.Y, $radius, $radius, 180, 90)
$path.AddArc($rect.Right - $radius, $rect.Y, $radius, $radius, 270, 90)
$path.AddArc($rect.Right - $radius, $rect.Bottom - $radius, $radius, $radius, 0, 90)
$path.AddArc($rect.X, $rect.Bottom - $radius, $radius, $radius, 90, 90)
$path.CloseFigure()

$g.SetClip($path)
$g.DrawImage($img, 0, 0, $img.Width, $img.Height)

$img.Dispose()
$bmp.Save($dstPath, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
$g.Dispose()

# Overwrite original
Copy-Item $dstPath $srcPath -Force
