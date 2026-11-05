# Creates a desktop shortcut to the hidden-window launcher.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$desktop = [Environment]::GetFolderPath('Desktop')
$target = Join-Path $root 'Wrestling Chronology.vbs'
$icon = Join-Path $root 'public\media\icon.ico'

$wsh = New-Object -ComObject WScript.Shell
$shortcut = $wsh.CreateShortcut((Join-Path $desktop 'Wrestling Chronology.lnk'))
$shortcut.TargetPath = $target
$shortcut.WorkingDirectory = $root
$shortcut.IconLocation = "$icon,0"
$shortcut.Description = 'Wrestling Chronology — chronological wrestling archive'
$shortcut.WindowStyle = 1
$shortcut.Save()

Write-Host "Created: $desktop\Wrestling Chronology.lnk"
