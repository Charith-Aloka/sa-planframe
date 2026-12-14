param([int]$AppProcessId, [string]$TestFolder)
$ErrorActionPreference = 'Stop'
$resolvedFolder = [IO.Path]::GetFullPath($TestFolder)
$workspaceRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
if (-not $resolvedFolder.StartsWith(($workspaceRoot + '\'), [StringComparison]::OrdinalIgnoreCase)) { throw 'Test folder must stay in the workspace.' }
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
for ($attempt = 0; $attempt -lt 20; $attempt++) {
  $processes = @(Get-CimInstance Win32_Process)
  $owned = [Collections.Generic.HashSet[int]]::new()
  [void]$owned.Add($AppProcessId)
  do {
    $count = $owned.Count
    foreach ($process in $processes) { if ($owned.Contains([int]$process.ParentProcessId)) { [void]$owned.Add([int]$process.ProcessId) } }
  } while ($owned.Count -ne $count)
  $windows = [Windows.Automation.AutomationElement]::RootElement.FindAll([Windows.Automation.TreeScope]::Children, [Windows.Automation.Condition]::TrueCondition)
  foreach ($window in $windows) {
    if (-not $owned.Contains($window.Current.ProcessId)) { continue }
    $elements = $window.FindAll([Windows.Automation.TreeScope]::Descendants, [Windows.Automation.Condition]::TrueCondition)
    $folderEdit = $null; $selectButton = $null
    foreach ($element in $elements) {
      if ($attempt -eq 19 -and $window.Current.ClassName -eq '#32770') { Write-Output ($element.Current.ControlType.ProgrammaticName + ': ' + $element.Current.Name + ' ID=' + $element.Current.AutomationId) }
      if ($element.Current.ControlType -eq [Windows.Automation.ControlType]::Edit -and $element.Current.Name -match '^(Folder|File name):?$') { $folderEdit = $element }
      if ($element.Current.ControlType -eq [Windows.Automation.ControlType]::Button -and $element.Current.Name -match '^Select [Ff]older$') { $selectButton = $element }
    }
    if ($folderEdit -and $selectButton) {
      $value = $folderEdit.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern)
      $value.SetValue($resolvedFolder)
      $invoke = $selectButton.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern)
      $invoke.Invoke()
      Write-Output 'Selected the isolated test folder.'
      exit 0
    }
  }
  Start-Sleep -Milliseconds 250
}
throw 'Could not identify the folder picker belonging to the isolated test process.'
