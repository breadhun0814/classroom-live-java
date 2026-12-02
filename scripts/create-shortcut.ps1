param([switch]$Quiet,[string]$ShortcutDirectory)
$ErrorActionPreference = 'Stop'
try {
 $root = Split-Path $PSScriptRoot -Parent
 $launcher = Join-Path $root 'Server-App.vbs'
 $native = Join-Path $root 'ClassroomLive.exe'
 if (-not (Test-Path -LiteralPath $native) -and -not (Test-Path -LiteralPath $launcher)) { throw '서버 실행 파일이 없습니다. ZIP 전체를 압축 해제하세요.' }
 if (-not (Test-Path -LiteralPath (Join-Path $root 'data\server.json'))) { throw '기존 data\server.json이 있는 서버 폴더에서 실행하세요. data를 새로 만들거나 삭제하지 마세요.' }
 if (-not (Test-Path -LiteralPath $native)) {
  . (Join-Path $PSScriptRoot 'java-runtime.ps1')
  $javaInfo = Find-ClassroomJava -Root $root
  if (-not $javaInfo) { throw 'Java 실행 환경을 찾지 못했습니다. Java 포함 Windows ZIP을 다시 받아 전체 압축을 해제하세요.' }
  $javaw = $javaInfo.Javaw
 }
 if (-not (Test-Path -LiteralPath (Join-Path $root 'ServerControl.jar'))) { throw 'ServerControl.jar가 없습니다. 추가팩 전체를 복사하세요.' }
 $shell = New-Object -ComObject WScript.Shell
 $desktop = if ($ShortcutDirectory) { [IO.Path]::GetFullPath($ShortcutDirectory) } else { $shell.SpecialFolders.Item('Desktop') }
 if (-not (Test-Path -LiteralPath $desktop -PathType Container)) { throw '바로가기를 저장할 폴더가 없습니다.' }
 $shortcutPath = Join-Path $desktop 'Classroom Live 서버.lnk'
 $shortcut = $shell.CreateShortcut($shortcutPath)
 if (Test-Path -LiteralPath $native) {
  $shortcut.TargetPath = $native
  $shortcut.Arguments = ''
 } else {
  $shortcut.TargetPath = $javaw
  $shortcut.Arguments = '-Dfile.encoding=UTF-8 --add-modules jdk.httpserver -jar "' + (Join-Path $root 'ServerControl.jar') + '" --start'
 }
 $shortcut.WorkingDirectory = $root
 $shortcut.WindowStyle = 1
 $shortcut.Description = 'Classroom Live 서버 시작 및 종료'
 $appIcon = Join-Path $root 'ClassroomLive.ico'
 $shortcut.IconLocation = if (Test-Path -LiteralPath $appIcon) { $appIcon + ',0' } else { (Join-Path $env:SystemRoot 'System32\shell32.dll') + ',15' }
 $shortcut.Save()
 if (-not $Quiet) { $shell.Popup("바탕화면에 Classroom Live 서버 바로가기를 만들었습니다.`r`n이제 바로가기를 더블 클릭하면 검은 창 없이 서버 관리 앱이 열립니다.`r`n원본 서버 폴더는 이동하거나 삭제하지 마세요.",0,'Classroom Live',64) | Out-Null }
} catch {
 Write-Host $_.Exception.Message -ForegroundColor Red
 exit 1
}
