Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.Drawing

function Draw-ShadowText {
  param(
    [System.Drawing.Graphics]$Graphics,
    [string]$Text,
    [System.Drawing.Font]$Font,
    [System.Drawing.Brush]$Brush,
    [System.Drawing.Brush]$ShadowBrush,
    [float]$X,
    [float]$Y
  )

  $Graphics.DrawString($Text, $Font, $ShadowBrush, $X + 3, $Y + 3)
  $Graphics.DrawString($Text, $Font, $Brush, $X, $Y)
}

function Fill-TileRect {
  param(
    [System.Drawing.Graphics]$Graphics,
    [System.Drawing.Image]$Image,
    [System.Drawing.RectangleF]$Rect,
    [float]$Scale = 0.45
  )

  $brush = New-Object System.Drawing.TextureBrush($Image, [System.Drawing.Drawing2D.WrapMode]::Tile)
  $matrix = New-Object System.Drawing.Drawing2D.Matrix
  try {
    $matrix.Scale($Scale, $Scale)
    $brush.Transform = $matrix
    $Graphics.FillRectangle($brush, $Rect)
  } finally {
    $matrix.Dispose()
    $brush.Dispose()
  }
}

function Fill-TilePolygon {
  param(
    [System.Drawing.Graphics]$Graphics,
    [System.Drawing.Image]$Image,
    [System.Drawing.PointF[]]$Points,
    [float]$Scale = 0.45
  )

  $brush = New-Object System.Drawing.TextureBrush($Image, [System.Drawing.Drawing2D.WrapMode]::Tile)
  $matrix = New-Object System.Drawing.Drawing2D.Matrix
  try {
    $matrix.Scale($Scale, $Scale)
    $brush.Transform = $matrix
    $Graphics.FillPolygon($brush, $Points)
  } finally {
    $matrix.Dispose()
    $brush.Dispose()
  }
}

function Draw-CapsuleEnemy {
  param(
    [System.Drawing.Graphics]$Graphics,
    [float]$X,
    [float]$Y,
    [float]$Width,
    [float]$Height
  )

  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $gradient = $null
  $outline = $null
  try {
    $path.AddArc($X, $Y, $Width, $Width, 180, 180)
    $path.AddArc($X, $Y + $Height - $Width, $Width, $Width, 0, 180)
    $path.CloseFigure()

    $gradient = [System.Drawing.Drawing2D.LinearGradientBrush]::new(
      [System.Drawing.PointF]::new($X, $Y),
      [System.Drawing.PointF]::new($X + $Width, $Y + $Height),
      [System.Drawing.Color]::FromArgb(255, 255, 112, 112),
      [System.Drawing.Color]::FromArgb(255, 135, 15, 15)
    )
    $outline = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 255, 180, 180), 2)

    $Graphics.FillPath($gradient, $path)
    $Graphics.DrawPath($outline, $path)
  } finally {
    if ($null -ne $outline) {
      $outline.Dispose()
    }
    if ($null -ne $gradient) {
      $gradient.Dispose()
    }
    $path.Dispose()
  }
}

$projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$textureDir = Join-Path $projectRoot "public/assets/textures"
$outDir = Join-Path $projectRoot "release/itch"

New-Item -ItemType Directory -Path $outDir -Force | Out-Null

$floorPath = Join-Path $textureDir "floor_diff.jpg"
$wallPath = Join-Path $textureDir "wall_diff.jpg"
$wallAltPath = Join-Path $textureDir "wall_alt_diff.jpg"

if (-not (Test-Path $floorPath)) { throw "Missing texture: $floorPath" }
if (-not (Test-Path $wallPath)) { throw "Missing texture: $wallPath" }
if (-not (Test-Path $wallAltPath)) { throw "Missing texture: $wallAltPath" }

$floorTexture = [System.Drawing.Image]::FromFile($floorPath)
$wallTexture = [System.Drawing.Image]::FromFile($wallPath)
$wallAltTexture = [System.Drawing.Image]::FromFile($wallAltPath)

try {
  # Cover image (itch.io cover format target: 630x500)
  $coverWidth = 630
  $coverHeight = 500
  $cover = New-Object System.Drawing.Bitmap($coverWidth, $coverHeight)
  $g = [System.Drawing.Graphics]::FromImage($cover)
  $coverBase = $null
  $overlayBrush = $null
  $glowBrush = $null
  $titleFont = $null
  $tagFont = $null
  $accentPen = $null
  $titleBrush = $null
  $tagBrush = $null
  $shadowBrush = $null
  try {
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

    $coverBase = [System.Drawing.Drawing2D.LinearGradientBrush]::new(
      [System.Drawing.Point]::new(0, 0),
      [System.Drawing.Point]::new(0, $coverHeight),
      [System.Drawing.Color]::FromArgb(255, 10, 13, 24),
      [System.Drawing.Color]::FromArgb(255, 8, 8, 16)
    )
    $g.FillRectangle($coverBase, 0, 0, $coverWidth, $coverHeight)

    Fill-TileRect -Graphics $g -Image $wallTexture -Rect ([System.Drawing.RectangleF]::new(0, 0, $coverWidth, $coverHeight)) -Scale 0.36

    $overlayBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(155, 5, 7, 20))
    $g.FillRectangle($overlayBrush, 0, 0, $coverWidth, $coverHeight)

    $glowPath = New-Object System.Drawing.Drawing2D.GraphicsPath
    try {
      $glowPath.AddEllipse(350, 70, 250, 250)
      $glowBrush = New-Object System.Drawing.Drawing2D.PathGradientBrush($glowPath)
      $glowBrush.CenterColor = [System.Drawing.Color]::FromArgb(150, 255, 70, 70)
      $glowBrush.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 255, 70, 70))
      $g.FillEllipse($glowBrush, 350, 70, 250, 250)
    } finally {
      $glowPath.Dispose()
    }

    Draw-CapsuleEnemy -Graphics $g -X 425 -Y 120 -Width 110 -Height 210

    $accentPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(200, 255, 120, 120), 4)
    $g.DrawLine($accentPen, 200, 350, 415, 210)

    $titleFont = New-Object System.Drawing.Font("Segoe UI Black", 56, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
    $tagFont = New-Object System.Drawing.Font("Segoe UI Semibold", 24, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
    $titleBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(245, 236, 242, 255))
    $tagBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(230, 185, 214, 255))
    $shadowBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(220, 0, 0, 0))

    Draw-ShadowText -Graphics $g -Text "PROJECT ABYSS" -Font $titleFont -Brush $titleBrush -ShadowBrush $shadowBrush -X 24 -Y 130
    Draw-ShadowText -Graphics $g -Text "COREBREAK" -Font $titleFont -Brush $titleBrush -ShadowBrush $shadowBrush -X 24 -Y 195
    Draw-ShadowText -Graphics $g -Text "Descend. Adapt. Break the Core." -Font $tagFont -Brush $tagBrush -ShadowBrush $shadowBrush -X 30 -Y 300
  } finally {
    if ($null -ne $coverBase) { $coverBase.Dispose() }
    if ($null -ne $overlayBrush) { $overlayBrush.Dispose() }
    if ($null -ne $glowBrush) { $glowBrush.Dispose() }
    if ($null -ne $accentPen) { $accentPen.Dispose() }
    if ($null -ne $titleFont) { $titleFont.Dispose() }
    if ($null -ne $tagFont) { $tagFont.Dispose() }
    if ($null -ne $titleBrush) { $titleBrush.Dispose() }
    if ($null -ne $tagBrush) { $tagBrush.Dispose() }
    if ($null -ne $shadowBrush) { $shadowBrush.Dispose() }
    $g.Dispose()
  }

  $coverOut = Join-Path $outDir "cover.png"
  $cover.Save($coverOut, [System.Drawing.Imaging.ImageFormat]::Png)
  $cover.Dispose()

  # Screenshot image (16:9 gameplay-like frame)
  $shotWidth = 1280
  $shotHeight = 720
  $shot = New-Object System.Drawing.Bitmap($shotWidth, $shotHeight)
  $g2 = [System.Drawing.Graphics]::FromImage($shot)
  $sceneGradient = $null
  $vignetteBrush = $null
  $hudBrush = $null
  $hudFramePen = $null
  $enemyGlow = $null
  $enemyFont = $null
  $uiFont = $null
  $smallFont = $null
  $crossPen = $null
  $hpFill = $null
  $staminaFill = $null
  try {
    $g2.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g2.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

    $sceneGradient = [System.Drawing.Drawing2D.LinearGradientBrush]::new(
      [System.Drawing.Point]::new(0, 0),
      [System.Drawing.Point]::new(0, $shotHeight),
      [System.Drawing.Color]::FromArgb(255, 14, 20, 38),
      [System.Drawing.Color]::FromArgb(255, 6, 8, 15)
    )
    $g2.FillRectangle($sceneGradient, 0, 0, $shotWidth, $shotHeight)

    $leftWall = @(
      [System.Drawing.PointF]::new(0, 130),
      [System.Drawing.PointF]::new(340, 220),
      [System.Drawing.PointF]::new(240, 720),
      [System.Drawing.PointF]::new(0, 720)
    )
    $rightWall = @(
      [System.Drawing.PointF]::new(1280, 130),
      [System.Drawing.PointF]::new(940, 220),
      [System.Drawing.PointF]::new(1040, 720),
      [System.Drawing.PointF]::new(1280, 720)
    )
    $backWall = @(
      [System.Drawing.PointF]::new(430, 170),
      [System.Drawing.PointF]::new(850, 170),
      [System.Drawing.PointF]::new(860, 430),
      [System.Drawing.PointF]::new(420, 430)
    )
    $floorPoly = @(
      [System.Drawing.PointF]::new(0, 360),
      [System.Drawing.PointF]::new(1280, 360),
      [System.Drawing.PointF]::new(1080, 720),
      [System.Drawing.PointF]::new(200, 720)
    )

    Fill-TilePolygon -Graphics $g2 -Image $wallTexture -Points $leftWall -Scale 0.32
    Fill-TilePolygon -Graphics $g2 -Image $wallAltTexture -Points $rightWall -Scale 0.33
    Fill-TilePolygon -Graphics $g2 -Image $wallTexture -Points $backWall -Scale 0.26
    Fill-TilePolygon -Graphics $g2 -Image $floorTexture -Points $floorPoly -Scale 0.5

    $enemyGlowPath = New-Object System.Drawing.Drawing2D.GraphicsPath
    try {
      $enemyGlowPath.AddEllipse(530, 240, 220, 250)
      $enemyGlow = New-Object System.Drawing.Drawing2D.PathGradientBrush($enemyGlowPath)
      $enemyGlow.CenterColor = [System.Drawing.Color]::FromArgb(170, 255, 96, 96)
      $enemyGlow.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 255, 96, 96))
      $g2.FillEllipse($enemyGlow, 530, 240, 220, 250)
    } finally {
      $enemyGlowPath.Dispose()
    }

    Draw-CapsuleEnemy -Graphics $g2 -X 610 -Y 275 -Width 75 -Height 170

    $impactPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 255, 140, 140), 5)
    try {
      $g2.DrawLine($impactPen, 760, 350, 680, 340)
      $g2.DrawLine($impactPen, 760, 350, 700, 300)
      $g2.DrawLine($impactPen, 760, 350, 710, 380)
    } finally {
      $impactPen.Dispose()
    }

    $vignetteBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(85, 0, 0, 0))
    $g2.FillRectangle($vignetteBrush, 0, 0, $shotWidth, 90)
    $g2.FillRectangle($vignetteBrush, 0, 640, $shotWidth, 80)

    $hudBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(120, 6, 11, 24))
    $hudFramePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(185, 120, 190, 255), 2)
    $g2.FillRectangle($hudBrush, 24, 24, 430, 120)
    $g2.DrawRectangle($hudFramePen, 24, 24, 430, 120)
    $g2.FillRectangle($hudBrush, 24, 154, 280, 220)
    $g2.DrawRectangle($hudFramePen, 24, 154, 280, 220)

    $uiFont = New-Object System.Drawing.Font("Segoe UI Semibold", 28, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
    $smallFont = New-Object System.Drawing.Font("Segoe UI Semibold", 22, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
    $enemyFont = New-Object System.Drawing.Font("Segoe UI", 24, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
    $whiteBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(240, 245, 255, 255))
    $shadowBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(220, 0, 0, 0))
    try {
      Draw-ShadowText -Graphics $g2 -Text "Floor 3 - Void Sector" -Font $uiFont -Brush $whiteBrush -ShadowBrush $shadowBrush -X 42 -Y 34
      Draw-ShadowText -Graphics $g2 -Text "Weapon: Staff" -Font $smallFont -Brush $whiteBrush -ShadowBrush $shadowBrush -X 42 -Y 84
      Draw-ShadowText -Graphics $g2 -Text "Elite Enemy" -Font $enemyFont -Brush $whiteBrush -ShadowBrush $shadowBrush -X 574 -Y 238
      Draw-ShadowText -Graphics $g2 -Text "Click: Attack   E: Skill   Q: Ultimate" -Font $smallFont -Brush $whiteBrush -ShadowBrush $shadowBrush -X 720 -Y 660
    } finally {
      $whiteBrush.Dispose()
      $shadowBrush.Dispose()
    }

    $hpFill = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(220, 255, 95, 95))
    $staminaFill = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(220, 120, 255, 190))
    $hpBack = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(170, 35, 40, 60))
    $g2.FillRectangle($hpBack, 330, 84, 110, 20)
    $g2.FillRectangle($hpFill, 330, 84, 88, 20)
    $g2.FillRectangle($hpBack, 330, 112, 110, 20)
    $g2.FillRectangle($staminaFill, 330, 112, 96, 20)
    $hpBack.Dispose()

    $mapBack = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(150, 10, 16, 33))
    $corridorBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(170, 60, 100, 160))
    $nodeBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(220, 135, 205, 255))
    try {
      $g2.FillRectangle($mapBack, 35, 165, 258, 198)
      $g2.FillRectangle($corridorBrush, 80, 220, 140, 20)
      $g2.FillRectangle($corridorBrush, 190, 220, 20, 120)
      $g2.FillRectangle($corridorBrush, 110, 310, 100, 20)
      $g2.FillEllipse($nodeBrush, 70, 210, 24, 24)
      $g2.FillEllipse($nodeBrush, 210, 210, 24, 24)
      $g2.FillEllipse($nodeBrush, 210, 320, 24, 24)
      $g2.FillEllipse($nodeBrush, 110, 300, 24, 24)
      $playerBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 255, 125, 125))
      try {
        $g2.FillEllipse($playerBrush, 108, 308, 10, 10)
      } finally {
        $playerBrush.Dispose()
      }
    } finally {
      $mapBack.Dispose()
      $corridorBrush.Dispose()
      $nodeBrush.Dispose()
    }

    $crossPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(235, 245, 245, 255), 2)
    $g2.DrawLine($crossPen, 640, 350, 640, 370)
    $g2.DrawLine($crossPen, 630, 360, 650, 360)
  } finally {
    if ($null -ne $sceneGradient) { $sceneGradient.Dispose() }
    if ($null -ne $vignetteBrush) { $vignetteBrush.Dispose() }
    if ($null -ne $hudBrush) { $hudBrush.Dispose() }
    if ($null -ne $hudFramePen) { $hudFramePen.Dispose() }
    if ($null -ne $enemyGlow) { $enemyGlow.Dispose() }
    if ($null -ne $enemyFont) { $enemyFont.Dispose() }
    if ($null -ne $uiFont) { $uiFont.Dispose() }
    if ($null -ne $smallFont) { $smallFont.Dispose() }
    if ($null -ne $crossPen) { $crossPen.Dispose() }
    if ($null -ne $hpFill) { $hpFill.Dispose() }
    if ($null -ne $staminaFill) { $staminaFill.Dispose() }
    $g2.Dispose()
  }

  $shotOut = Join-Path $outDir "screenshot_01.png"
  $shot.Save($shotOut, [System.Drawing.Imaging.ImageFormat]::Png)
  $shot.Dispose()

  Write-Host "Generated:"
  Write-Host "  $coverOut"
  Write-Host "  $shotOut"
} finally {
  $floorTexture.Dispose()
  $wallTexture.Dispose()
  $wallAltTexture.Dispose()
}
