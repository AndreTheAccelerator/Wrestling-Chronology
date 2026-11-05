' Wrestling Chronology — PC edition
' Starts the local server without a console window. Close it from Settings → Quit app.

Option Explicit
Dim shell, fso, base, script
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
base = fso.GetParentFolderName(WScript.ScriptFullName)
script = base & "\server.js"

If Not fso.FileExists(script) Then
  MsgBox "server.js was not found next to this launcher.", 16, "Wrestling Chronology"
  WScript.Quit 1
End If

If shell.Run("cmd /c where node >nul 2>nul", 0, True) <> 0 Then
  MsgBox "Node.js was not found on this PC." & vbCrLf & vbCrLf & _
         "Install the LTS build from https://nodejs.org/ and try again.", 16, "Wrestling Chronology"
  WScript.Quit 1
End If

shell.CurrentDirectory = base
shell.Run "node """ & script & """", 0, False
