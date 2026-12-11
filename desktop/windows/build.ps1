param(
  [ValidateSet("x64", "Win32")]
  [string]$Architecture = "x64",
  [ValidateSet("Debug", "Release", "RelWithDebInfo", "MinSizeRel")]
  [string]$Configuration = "Release"
)

$ErrorActionPreference = "Stop"
$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot "../..")).Path
$temporaryRoot = Join-Path ([System.IO.Path]::GetTempPath()) "MiniForge3D-$([guid]::NewGuid().ToString('N'))"
$webViewVersion = "1.0.2903.40"
$packageUrl = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$webViewVersion/microsoft.web.webview2.$webViewVersion.nupkg"
$outputDirectory = Join-Path $repositoryRoot "dist/windows"
$outputArchive = Join-Path $outputDirectory "MiniForge3D-Windows-$($Architecture.ToLowerInvariant()).zip"

function Assert-LastCommandSucceeded([string]$CommandName) {
  if ($LASTEXITCODE -ne 0) {
    throw "$CommandName failed with exit code $LASTEXITCODE."
  }
}

try {
  $null = New-Item -ItemType Directory -Path $temporaryRoot
  $webViewPackage = Join-Path $temporaryRoot "webview2.nupkg"
  $webViewArchive = Join-Path $temporaryRoot "webview2.zip"
  $webViewDirectory = Join-Path $temporaryRoot "webview2"
  $buildDirectory = Join-Path $temporaryRoot "build"
  $packageDirectory = Join-Path $temporaryRoot "package"

  Push-Location $repositoryRoot
  try {
    bun install --frozen-lockfile
    Assert-LastCommandSucceeded "bun install"
    bun run build
    Assert-LastCommandSucceeded "Angular build"
  } finally {
    Pop-Location
  }

  $angularOutput = Join-Path $repositoryRoot "dist/app"
  $browserIndex = Get-ChildItem -Path $angularOutput -File -Recurse -ErrorAction SilentlyContinue |
    Where-Object {
      $_.Name -in @("index.html", "index.csr.html") -and
        $_.FullName -notmatch '[\\/]server[\\/]'
    } |
    Sort-Object @{ Expression = { if ($_.Name -eq "index.html") { 0 } else { 1 } } } |
    Select-Object -First 1
  if ($null -eq $browserIndex) {
    throw "Angular browser index.html or index.csr.html was not found under $angularOutput."
  }
  $browserAssets = $browserIndex.Directory.FullName
  if ($browserIndex.Name -eq "index.csr.html") {
    Copy-Item -LiteralPath $browserIndex.FullName -Destination (Join-Path $browserAssets "index.html")
  }

  Invoke-WebRequest -Uri $packageUrl -OutFile $webViewPackage
  Copy-Item -LiteralPath $webViewPackage -Destination $webViewArchive
  Expand-Archive -LiteralPath $webViewArchive -DestinationPath $webViewDirectory

  cmake -S (Join-Path $PSScriptRoot ".") -B $buildDirectory -A $Architecture `
    "-DWEBVIEW2_SDK_DIR=$webViewDirectory" "-DWEB_ASSETS_DIR=$browserAssets"
  Assert-LastCommandSucceeded "CMake configure"
  cmake --build $buildDirectory --config $Configuration --parallel
  Assert-LastCommandSucceeded "CMake build"

  $executableDirectory = Join-Path $buildDirectory $Configuration
  $null = New-Item -ItemType Directory -Path $packageDirectory
  Copy-Item -LiteralPath (Join-Path $executableDirectory "MiniForge3D.exe") -Destination $packageDirectory
  Copy-Item -LiteralPath (Join-Path $executableDirectory "web") -Destination $packageDirectory -Recurse
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot "README.md") -Destination $packageDirectory
  $null = New-Item -ItemType Directory -Path $outputDirectory -Force
  Compress-Archive -Path (Join-Path $packageDirectory "*") -DestinationPath $outputArchive -Force

  Write-Host "Created $outputArchive"
} finally {
  if (Test-Path $temporaryRoot) {
    Remove-Item -LiteralPath $temporaryRoot -Recurse -Force
  }
}
