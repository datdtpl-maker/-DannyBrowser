Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
strPath = fso.GetParentFolderName(WScript.ScriptFullName)
WshShell.CurrentDirectory = strPath

' Only launch backend if port 45454 is not already listening
Dim httpTest, alreadyUp
alreadyUp = False
On Error Resume Next
Set httpTest = CreateObject("MSXML2.ServerXMLHTTP.6.0")
httpTest.setTimeouts 800, 800, 800, 800
httpTest.Open "GET", "http://127.0.0.1:45454/api/overview", False
httpTest.Send
If Err.Number = 0 And httpTest.Status = 200 Then
  alreadyUp = True
End If
On Error GoTo 0

If Not alreadyUp Then
  WshShell.Run "node.exe """ & strPath & "\dist\server.js""", 0, False
  WScript.Sleep 2200
End If

chromePath = "C:\Program Files\Google\Chrome\Application\chrome.exe"
If fso.FileExists(chromePath) Then
  WshShell.Run """" & chromePath & """ --app=http://127.0.0.1:45454 --window-size=1420,900", 1, False
Else
  WshShell.Run "http://127.0.0.1:45454", 1, False
End If
