# Steward 沙箱

只用于验证派活链路。这里的文件可以随便改，不属于任何真实项目。

用显式工作区派活：

```powershell
node ..\steward.mjs dispatch "在 sandbox 里写一个 hello.txt" --workspace sandbox --run
```