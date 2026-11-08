# 下载占位菜品/营销图并裁切成小程序用的尺寸
# 用法: powershell -File fetch-images.ps1
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

Add-Type -AssemblyName System.Drawing

$root = 'D:\Desktop\DSH_Test\shacha-noodle-ordering\miniprogram\images'
$dishDir = Join-Path $root 'dishes'
$bannerDir = Join-Path $root 'banners'
New-Item -ItemType Directory -Force -Path $dishDir, $bannerDir | Out-Null

$D = 'https://www.themealdb.com/images/media/meals/'
$C = 'https://www.thecocktaildb.com/images/media/drink/'

# name, url, outFile, width, height
$jobs = @(
  @{ n='dish-noodle-classic'; u=($D + '118oj61763423896.jpg'); f='noodle-classic.jpg'; w=400; h=400 },
  @{ n='dish-noodle-seafood'; u=($D + 'rvypwy1503069308.jpg');  f='noodle-seafood.jpg'; w=400; h=400 },
  @{ n='dish-noodle-beef';    u=($D + 'pbzcrx1763765096.jpg');  f='noodle-beef.jpg';    w=400; h=400 },
  @{ n='dish-egg';            u=($D + '47y6ii1765658818.jpg');  f='egg.jpg';            w=400; h=400 },
  @{ n='dish-meat';           u=($D + '1529444830.jpg');        f='meat.jpg';           w=400; h=400 },
  @{ n='dish-seafood';        u=($D + '1525873040.jpg');        f='seafood.jpg';        w=400; h=400 },
  @{ n='dish-milk-tea';       u=($C + 'trvwpu1441245568.jpg');  f='milk-tea.jpg';       w=400; h=400 },
  @{ n='dish-lemonade';       u=($C + 'b3n0ge1503565473.jpg');  f='lemonade.jpg';       w=400; h=400 },
  @{ n='banner-1';            u=($D + 'ikizdm1763760862.jpg');  f='banner-1.jpg';       w=750; h=360 },
  @{ n='banner-2';            u=($D + 'tzsy461763769901.jpg');  f='banner-2.jpg';       w=750; h=360 },
  @{ n='banner-3';            u=($D + 'zry07j1763779321.jpg');  f='banner-3.jpg';       w=750; h=360 }
)

function Save-CroppedJpeg([string]$url, [string]$outPath, [int]$tw, [int]$th, [int]$quality) {
  $tmp = [System.IO.Path]::GetTempFileName()
  try {
    Invoke-WebRequest -Uri $url -OutFile $tmp -TimeoutSec 60 -UseBasicParsing
    $src = [System.Drawing.Image]::FromFile($tmp)
    try {
      $scale = [Math]::Max($tw / $src.Width, $th / $src.Height)
      $sw = [int][Math]::Ceiling($tw / $scale)
      $sh = [int][Math]::Ceiling($th / $scale)
      $sx = [int](($src.Width - $sw) / 2)
      $sy = [int](($src.Height - $sh) / 2)
      $bmp = New-Object System.Drawing.Bitmap($tw, $th)
      try {
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        try {
          $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
          $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
          $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
          $dst = New-Object System.Drawing.Rectangle(0, 0, $tw, $th)
          $srcRect = New-Object System.Drawing.Rectangle($sx, $sy, $sw, $sh)
          $g.DrawImage($src, $dst, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
        } finally { $g.Dispose() }

        $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
        $params = New-Object System.Drawing.Imaging.EncoderParameters(1)
        $params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]$quality)
        $bmp.Save($outPath, $codec, $params)
      } finally { $bmp.Dispose() }
    } finally { $src.Dispose() }
  } finally {
    if (Test-Path $tmp) { Remove-Item $tmp -Force }
  }
}

$total = 0
foreach ($j in $jobs) {
  $dir = if ($j.f -like 'banner-*') { $bannerDir } else { $dishDir }
  $out = Join-Path $dir $j.f
  try {
    Save-CroppedJpeg $j.u $out $j.w $j.h 82
    $kb = [math]::Round((Get-Item $out).Length / 1KB, 1)
    $total += (Get-Item $out).Length
    "OK   {0,-22} {1,7} KB  {2}x{3}" -f $j.f, $kb, $j.w, $j.h
  } catch {
    "FAIL {0,-22} {1}" -f $j.f, $_.Exception.Message
  }
}
"TOTAL: {0} KB" -f [math]::Round($total / 1KB, 1)
