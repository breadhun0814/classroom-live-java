Option Explicit
' Universal participant tool. No server address, CA or private key is embedded.
Dim sh, fs, scratch, checkOnly, code, failure
Set sh = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
scratch = ""
checkOnly = False
If WScript.Arguments.Count > 0 Then
    If WScript.Arguments.Count <> 1 Then WScript.Quit 2
    If LCase(WScript.Arguments(0)) <> "/check" Then WScript.Quit 2
    checkOnly = True
End If
code = PrepareAndRun()
Cleanup
If code <> 0 And Not checkOnly Then
    MsgBox "참가자 도구를 열지 못했습니다. 참가자 ZIP 방식으로 다시 시도하세요." & vbCrLf & failure, vbExclamation, "Classroom Live"
End If
WScript.Quit code

Function PrepareAndRun()
    On Error Resume Next
    Dim payload, command, powershell, result, temporaryRoot
    PrepareAndRun = 1
    temporaryRoot = fs.GetAbsolutePathName(fs.GetSpecialFolder(2))
    scratch = fs.BuildPath(temporaryRoot, "ClassroomLive-Participant-" & fs.GetTempName())
    fs.CreateFolder scratch
    If Err.Number <> 0 Then
        failure = Err.Description
        scratch = ""
        Exit Function
    End If
__PAYLOAD__
    If Err.Number <> 0 Then
        failure = Err.Description
        Exit Function
    End If
    powershell = fs.BuildPath(fs.GetSpecialFolder(0), "System32\WindowsPowerShell\v1.0\powershell.exe")
    command = Quote(powershell) & " -NoLogo -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File " & Quote(fs.BuildPath(scratch, "Connect-To-Server.ps1"))
    If checkOnly Then command = command & " -PackageCheck"
    result = sh.Run(command, 0, True)
    If Err.Number <> 0 Then
        failure = Err.Description
        Exit Function
    End If
    PrepareAndRun = result
End Function

Sub WriteBytes(file, encoded)
    Dim document, node, stream
    Set document = CreateObject("Msxml2.DOMDocument.6.0")
    Set node = document.createElement("payload")
    node.dataType = "bin.base64"
    node.text = encoded
    Set stream = CreateObject("ADODB.Stream")
    stream.Type = 1
    stream.Open
    stream.Write node.nodeTypedValue
    stream.SaveToFile file, 2
    stream.Close
End Sub

Function Quote(value)
    Quote = Chr(34) & value & Chr(34)
End Function

Sub Cleanup()
    On Error Resume Next
    Dim temporaryRoot, name, folder
    If scratch = "" Then Exit Sub
    temporaryRoot = fs.GetAbsolutePathName(fs.GetSpecialFolder(2))
    If LCase(fs.GetParentFolderName(fs.GetAbsolutePathName(scratch))) <> LCase(temporaryRoot) Then Exit Sub
    If Left(fs.GetFileName(scratch), Len("ClassroomLive-Participant-")) <> "ClassroomLive-Participant-" Then Exit Sub
    For Each name In Array("Connect-To-Server.ps1", "Install-Certificate.ps1")
        If fs.FileExists(fs.BuildPath(scratch, name)) Then fs.DeleteFile fs.BuildPath(scratch, name), True
    Next
    Set folder = fs.GetFolder(scratch)
    If folder.Files.Count = 0 And folder.SubFolders.Count = 0 Then fs.DeleteFolder scratch, False
End Sub
