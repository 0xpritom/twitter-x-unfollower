[System.Reflection.Assembly]::LoadWithPartialName("System.Drawing")
$img = [System.Drawing.Image]::FromFile("d:\Anti_gravity_Workspace\TwitterUnfollower\icons\icon.jpg")
$img.Save("d:\Anti_gravity_Workspace\TwitterUnfollower\icons\icon.png", [System.Drawing.Imaging.ImageFormat]::Png)
$img.Dispose()
