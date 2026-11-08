Add-Type -AssemblyName System.Drawing

$out = 'D:\Desktop\DSH_Test\shacha-noodle-ordering\miniprogram\images'
$iconDir = Join-Path $out 'icons'
New-Item -ItemType Directory -Force -Path $iconDir | Out-Null

$INK      = [System.Drawing.ColorTranslator]::FromHtml('#8C877B')  # 未选中 tab
$ACTIVE   = [System.Drawing.ColorTranslator]::FromHtml('#B87500')  # 选中 tab
$MUTED    = [System.Drawing.ColorTranslator]::FromHtml('#8C877B')
$DARK     = [System.Drawing.ColorTranslator]::FromHtml('#2A2721')
$ON_DARK  = [System.Drawing.ColorTranslator]::FromHtml('#FFFFFF')

function New-Canvas([int]$size) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)
  return @{ bmp = $bmp; g = $g }
}

function New-Pen($color, [double]$w, [int]$size) {
  $p = New-Object System.Drawing.Pen($color, [single]($size * $w))
  $p.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $p.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $p.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  return $p
}

function Pt([double]$v, [int]$size) { return [single]($size * $v) }

function Save-Icon($canvas, [string]$path, [int]$size) {
  $canvas.g.Dispose()
  $canvas.bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $canvas.bmp.Dispose()
}

# ---------- tabBar: 首页（房子） ----------
function Draw-Home($color, [int]$size, [string]$path) {
  $c = New-Canvas $size; $pen = New-Pen $color 0.072 $size
  $pts = @(
    (New-Object System.Drawing.PointF((Pt 0.18 $size), (Pt 0.46 $size))),
    (New-Object System.Drawing.PointF((Pt 0.50 $size), (Pt 0.18 $size))),
    (New-Object System.Drawing.PointF((Pt 0.82 $size), (Pt 0.46 $size)))
  )
  $c.g.DrawLines($pen, [System.Drawing.PointF[]]$pts)
  $c.g.DrawLine($pen, (Pt 0.26 $size), (Pt 0.44 $size), (Pt 0.26 $size), (Pt 0.80 $size))
  $c.g.DrawLine($pen, (Pt 0.74 $size), (Pt 0.44 $size), (Pt 0.74 $size), (Pt 0.80 $size))
  $c.g.DrawLine($pen, (Pt 0.26 $size), (Pt 0.80 $size), (Pt 0.74 $size), (Pt 0.80 $size))
  $pen.Dispose(); Save-Icon $c $path $size
}

# ---------- tabBar: 订单（票据） ----------
function Draw-Order($color, [int]$size, [string]$path) {
  $c = New-Canvas $size; $pen = New-Pen $color 0.072 $size
  $rect = New-Object System.Drawing.RectangleF((Pt 0.24 $size), (Pt 0.16 $size), (Pt 0.52 $size), (Pt 0.68 $size))
  $c.g.DrawRectangle($pen, $rect.X, $rect.Y, $rect.Width, $rect.Height)
  $c.g.DrawLine($pen, (Pt 0.36 $size), (Pt 0.38 $size), (Pt 0.64 $size), (Pt 0.38 $size))
  $c.g.DrawLine($pen, (Pt 0.36 $size), (Pt 0.54 $size), (Pt 0.64 $size), (Pt 0.54 $size))
  $c.g.DrawLine($pen, (Pt 0.36 $size), (Pt 0.68 $size), (Pt 0.54 $size), (Pt 0.68 $size))
  $pen.Dispose(); Save-Icon $c $path $size
}

# ---------- tabBar: 我的（人） ----------
function Draw-Profile($color, [int]$size, [string]$path) {
  $c = New-Canvas $size; $pen = New-Pen $color 0.072 $size
  $r = Pt 0.15 $size
  $c.g.DrawEllipse($pen, (Pt 0.5 $size) - $r, (Pt 0.20 $size), ($r * 2), ($r * 2))
  $arc = New-Object System.Drawing.RectangleF((Pt 0.20 $size), (Pt 0.54 $size), (Pt 0.60 $size), (Pt 0.52 $size))
  $c.g.DrawArc($pen, $arc, 180, 180)
  $pen.Dispose(); Save-Icon $c $path $size
}

$tab = 81
Draw-Home    $INK    $tab (Join-Path $out 'home.png')
Draw-Home    $ACTIVE $tab (Join-Path $out 'home-active.png')
Draw-Order   $INK    $tab (Join-Path $out 'order.png')
Draw-Order   $ACTIVE $tab (Join-Path $out 'order-active.png')
Draw-Profile $INK    $tab (Join-Path $out 'profile.png')
Draw-Profile $ACTIVE $tab (Join-Path $out 'profile-active.png')

# ---------- 界面图标（96px，WXSS 里缩放到 32rpx 级别） ----------
function Draw-Search($color, [int]$size, [string]$path) {
  $c = New-Canvas $size; $pen = New-Pen $color 0.085 $size
  $d = Pt 0.46 $size
  $c.g.DrawEllipse($pen, (Pt 0.16 $size), (Pt 0.16 $size), $d, $d)
  $c.g.DrawLine($pen, (Pt 0.62 $size), (Pt 0.62 $size), (Pt 0.84 $size), (Pt 0.84 $size))
  $pen.Dispose(); Save-Icon $c $path $size
}

function Draw-Cart($color, [int]$size, [string]$path) {
  $c = New-Canvas $size; $pen = New-Pen $color 0.085 $size
  # 提篮：上口梯形 + 提手
  $pts = @(
    (New-Object System.Drawing.PointF((Pt 0.16 $size), (Pt 0.40 $size))),
    (New-Object System.Drawing.PointF((Pt 0.84 $size), (Pt 0.40 $size))),
    (New-Object System.Drawing.PointF((Pt 0.74 $size), (Pt 0.78 $size))),
    (New-Object System.Drawing.PointF((Pt 0.26 $size), (Pt 0.78 $size)))
  )
  $c.g.DrawPolygon($pen, [System.Drawing.PointF[]]$pts)
  $c.g.DrawArc($pen, (Pt 0.32 $size), (Pt 0.18 $size), (Pt 0.36 $size), (Pt 0.36 $size), 180, 180)
  $pen.Dispose(); Save-Icon $c $path $size
}

function Draw-Close($color, [int]$size, [string]$path) {
  $c = New-Canvas $size; $pen = New-Pen $color 0.10 $size
  $c.g.DrawLine($pen, (Pt 0.26 $size), (Pt 0.26 $size), (Pt 0.74 $size), (Pt 0.74 $size))
  $c.g.DrawLine($pen, (Pt 0.74 $size), (Pt 0.26 $size), (Pt 0.26 $size), (Pt 0.74 $size))
  $pen.Dispose(); Save-Icon $c $path $size
}

function Draw-Chevron($color, [int]$size, [string]$path) {
  $c = New-Canvas $size; $pen = New-Pen $color 0.10 $size
  $pts = @(
    (New-Object System.Drawing.PointF((Pt 0.38 $size), (Pt 0.22 $size))),
    (New-Object System.Drawing.PointF((Pt 0.64 $size), (Pt 0.50 $size))),
    (New-Object System.Drawing.PointF((Pt 0.38 $size), (Pt 0.78 $size)))
  )
  $c.g.DrawLines($pen, [System.Drawing.PointF[]]$pts)
  $pen.Dispose(); Save-Icon $c $path $size
}

function Draw-Pin($color, [int]$size, [string]$path) {
  $c = New-Canvas $size; $pen = New-Pen $color 0.085 $size
  $body = New-Object System.Drawing.Drawing2D.GraphicsPath
  $body.AddEllipse((Pt 0.20 $size), (Pt 0.10 $size), (Pt 0.60 $size), (Pt 0.60 $size))
  $body.AddPolygon([System.Drawing.PointF[]]@(
    (New-Object System.Drawing.PointF((Pt 0.30 $size), (Pt 0.58 $size))),
    (New-Object System.Drawing.PointF((Pt 0.70 $size), (Pt 0.58 $size))),
    (New-Object System.Drawing.PointF((Pt 0.50 $size), (Pt 0.92 $size)))
  ))
  $c.g.DrawPath($pen, $body)
  $c.g.FillEllipse((New-Object System.Drawing.SolidBrush($color)), (Pt 0.42 $size), (Pt 0.30 $size), (Pt 0.16 $size), (Pt 0.16 $size))
  $body.Dispose(); $pen.Dispose(); Save-Icon $c $path $size
}

$s = 96
Draw-Search  $MUTED  $s (Join-Path $iconDir 'search.png')
Draw-Cart    $DARK   $s (Join-Path $iconDir 'cart.png')
Draw-Cart    $ON_DARK $s (Join-Path $iconDir 'cart-white.png')
Draw-Close   $MUTED  $s (Join-Path $iconDir 'close.png')
Draw-Chevron $MUTED  $s (Join-Path $iconDir 'chevron.png')
Draw-Pin     $DARK   $s (Join-Path $iconDir 'pin.png')

Get-ChildItem $out -Filter '*.png' | Where-Object { $_.Name -notlike 'dish*' } | ForEach-Object { '{0,-22} {1,6} B' -f $_.Name, $_.Length }
Get-ChildItem $iconDir -Filter '*.png' | ForEach-Object { 'icons/{0,-16} {1,6} B' -f $_.Name, $_.Length }

# ---------- 外卖（包裹箱） ----------
function Draw-Box($color, [int]$size, [string]$path) {
  $c = New-Canvas $size; $pen = New-Pen $color 0.082 $size
  $top = @(
    (New-Object System.Drawing.PointF((Pt 0.50 $size), (Pt 0.14 $size))),
    (New-Object System.Drawing.PointF((Pt 0.84 $size), (Pt 0.32 $size))),
    (New-Object System.Drawing.PointF((Pt 0.50 $size), (Pt 0.50 $size))),
    (New-Object System.Drawing.PointF((Pt 0.16 $size), (Pt 0.32 $size)))
  )
  $c.g.DrawPolygon($pen, [System.Drawing.PointF[]]$top)
  $c.g.DrawLine($pen, (Pt 0.16 $size), (Pt 0.32 $size), (Pt 0.16 $size), (Pt 0.68 $size))
  $c.g.DrawLine($pen, (Pt 0.84 $size), (Pt 0.32 $size), (Pt 0.84 $size), (Pt 0.68 $size))
  $c.g.DrawLine($pen, (Pt 0.50 $size), (Pt 0.50 $size), (Pt 0.50 $size), (Pt 0.86 $size))
  $c.g.DrawLine($pen, (Pt 0.16 $size), (Pt 0.68 $size), (Pt 0.50 $size), (Pt 0.86 $size))
  $c.g.DrawLine($pen, (Pt 0.84 $size), (Pt 0.68 $size), (Pt 0.50 $size), (Pt 0.86 $size))
  $pen.Dispose(); Save-Icon $c $path $size
}

# ---------- 自取（店铺门面） ----------
function Draw-Store($color, [int]$size, [string]$path) {
  $c = New-Canvas $size; $pen = New-Pen $color 0.082 $size
  $c.g.DrawLine($pen, (Pt 0.16 $size), (Pt 0.40 $size), (Pt 0.16 $size), (Pt 0.84 $size))
  $c.g.DrawLine($pen, (Pt 0.84 $size), (Pt 0.40 $size), (Pt 0.84 $size), (Pt 0.84 $size))
  $c.g.DrawLine($pen, (Pt 0.16 $size), (Pt 0.84 $size), (Pt 0.84 $size), (Pt 0.84 $size))
  $c.g.DrawLine($pen, (Pt 0.16 $size), (Pt 0.40 $size), (Pt 0.50 $size), (Pt 0.16 $size))
  $c.g.DrawLine($pen, (Pt 0.50 $size), (Pt 0.16 $size), (Pt 0.84 $size), (Pt 0.40 $size))
  $c.g.DrawLine($pen, (Pt 0.36 $size), (Pt 0.84 $size), (Pt 0.36 $size), (Pt 0.60 $size))
  $c.g.DrawLine($pen, (Pt 0.36 $size), (Pt 0.60 $size), (Pt 0.64 $size), (Pt 0.60 $size))
  $c.g.DrawLine($pen, (Pt 0.64 $size), (Pt 0.60 $size), (Pt 0.64 $size), (Pt 0.84 $size))
  $pen.Dispose(); Save-Icon $c $path $size
}

Draw-Box    $MUTED  $s (Join-Path $iconDir 'box.png')
Draw-Store  $MUTED  $s (Join-Path $iconDir 'store.png')
