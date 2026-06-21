$root = 'D:\AI_project\PRD'
$desktop = [Environment]::GetFolderPath('Desktop')
$ws = New-Object -ComObject WScript.Shell
$shortcut = $ws.CreateShortcut((Join-Path $desktop 'MarketMind.lnk'))
$shortcut.TargetPath = $env:ComSpec
$shortcut.Arguments = '/c ""D:\AI_project\PRD\launch-marketmind.cmd""'
$shortcut.WorkingDirectory = $root
$shortcut.IconLocation = "$env:SystemRoot\System32\shell32.dll,1"
$shortcut.Save()
Write-Host "Desktop shortcut created: $(Join-Path $desktop 'MarketMind.lnk')"
