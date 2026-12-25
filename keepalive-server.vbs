Set WshShell = CreateObject("WScript.Shell")
Dim httpTest, alreadyUp
alreadyUp = False
On Error Resume Next
Set httpTest = CreateObject("MSXML2.ServerXMLHTTP.6.0")
httpTest.setTimeouts 800, 800, 800, 800
httpTest.Open "GET", "http://127.0.0.1:45454/api/overview", False
httpTest.Send
If Err.Number = 0 And httpTest.Status = 200 Then alreadyUp = True
On Error GoTo 0
If Not alreadyUp Then
  WshShell.CurrentDirectory = "C:\DannyBrowser"
  WshShell.Run """C:\Program Files\nodejs\node.exe"" ""C:\DannyBrowser\dist\server.js""", 0, False
End If
