// 物语工坊 / Monogatari Studio —— 卸载程序（C# 5 / .NET Framework 4，系统自带 csc.exe 编译）
// 装好后放在安装目录里（由安装程序复制过去），并登记到 HKCU 的卸载项里。
// 干的事：删桌面/开始菜单快捷方式 → 删注册表卸载项 → 删程序文件（物语工坊.exe、_internal、卸载程序自身）。
// 数据默认保留：data 文件夹（稿子、设定、书库、设置）只在用户明确选择「不保留」或传 /deletedata 时才删。
// 支持：/silent 静默卸载（默认保留 data）；/deletedata 连 data 一起删；/nosys 不动快捷方式与注册表（测试用）。
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;

static class UninstallProgram
{
    const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\MonogatariStudio";
    const string ShortcutName = "物语工坊.lnk";

    [STAThread]
    static void Main(string[] args)
    {
        bool silent = false;
        bool deleteData = false;
        bool noSys = false;
        foreach (string a in args)
        {
            if (string.Equals(a, "/silent", StringComparison.OrdinalIgnoreCase)) silent = true;
            if (string.Equals(a, "/deletedata", StringComparison.OrdinalIgnoreCase)) deleteData = true;
            if (string.Equals(a, "/nosys", StringComparison.OrdinalIgnoreCase)) noSys = true;
        }
        string dir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
        bool hasData = Directory.Exists(Path.Combine(dir, "data"));

        if (!silent)
        {
            try
            {
                if (Process.GetProcessesByName("物语工坊").Length > 0)
                {
                    MessageBox.Show("物语工坊还开着，请先把它关掉再卸载。", "卸载 物语工坊");
                    return;
                }
            }
            catch { }

            DialogResult r = MessageBox.Show(
                "要卸载「物语工坊」吗？\r\n\r\n会删掉程序文件与快捷方式：\r\n" + dir
                + "\r\n\r\n下一步可以选是否保留你的稿子与设置（data 文件夹）。",
                "卸载 物语工坊", MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2);
            if (r != DialogResult.Yes) return;

            if (hasData)
            {
                DialogResult keep = MessageBox.Show(
                    "保留你的稿子、设定、书库与设置（data 文件夹）吗？\r\n\r\n"
                    + "「是」：保留 data（推荐；以后重装到同一个文件夹还能读回）\r\n"
                    + "「否」：连 data 一起删除（不可恢复；想留请先备份）\r\n"
                    + "「取消」：先不卸载",
                    "卸载 物语工坊 · 保留数据", MessageBoxButtons.YesNoCancel, MessageBoxIcon.Question, MessageBoxDefaultButton.Button1);
                if (keep == DialogResult.Cancel) return;
                deleteData = (keep == DialogResult.No);
                if (deleteData)
                {
                    DialogResult sure = MessageBox.Show(
                        "确定连 data 一起删除吗？\r\n\r\n稿子、设定、书库、设置都会没，删了就找不回来。",
                        "卸载 物语工坊 · 删除数据", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2);
                    if (sure != DialogResult.Yes) return;
                }
            }
        }

        if (!noSys)
        {
            try
            {
                string desktop = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), ShortcutName);
                string start = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), ShortcutName);
                if (File.Exists(desktop)) File.Delete(desktop);
                if (File.Exists(start)) File.Delete(start);
            }
            catch { }
            try { Registry.CurrentUser.DeleteSubKeyTree(UninstallKey, false); }
            catch { }
        }

        bool keepData = hasData && !deleteData;

        /* 自己还在这个目录里跑，等 1.5 秒再让 PowerShell 清理。
           保留数据时：只删 data 以外的全部内容（重试几次，等本进程退出后把卸载程序自身也删掉）。 */
        try
        {
            string q = dir.Replace("'", "''");
            string ps;
            if (keepData)
            {
                string selfName = Path.GetFileName(Assembly.GetExecutingAssembly().Location).Replace("'", "''");
                ps = "Start-Sleep -Milliseconds 1500; $d='" + q + "'; "
                    + "for($i=0;$i -lt 8;$i++){ "
                    + "Get-ChildItem -LiteralPath $d -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne 'data' } | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }; "
                    + "if (-not (Test-Path -LiteralPath (Join-Path $d '" + selfName + "'))) { break }; "
                    + "Start-Sleep -Milliseconds 400 }; "
                    + "if (-not (Test-Path -LiteralPath (Join-Path $d 'data'))) { Remove-Item -LiteralPath $d -Recurse -Force -ErrorAction SilentlyContinue }";
            }
            else
            {
                ps = "Start-Sleep -Milliseconds 1500; Remove-Item -LiteralPath '" + q
                    + "' -Recurse -Force -ErrorAction SilentlyContinue";
            }
            ProcessStartInfo psi = new ProcessStartInfo("powershell",
                "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command \"" + ps + "\"");
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            /* 从 Explorer / 应用列表启动时，工作目录常常就是这个安装目录；PowerShell 若以它为当前目录，
               Remove-Item 删目录本身会失败（目录正在被占用）。固定到临时目录再删。 */
            try { psi.WorkingDirectory = Path.GetTempPath(); } catch { }
            Process.Start(psi);
        }
        catch { }

        if (!silent)
        {
            if (keepData)
            {
                MessageBox.Show("卸载完成：程序文件已清理，你的 data 文件夹已保留。\r\n\r\n" + Path.Combine(dir, "data")
                    + "\r\n\r\n以后重装到同一个文件夹还能读回；不需要的话可以自己删掉这个 data 文件夹。",
                    "卸载 物语工坊");
            }
            else if (hasData)
            {
                MessageBox.Show("卸载完成：程序与 data 已删除。", "卸载 物语工坊");
            }
            else
            {
                MessageBox.Show("卸载完成，程序文件夹马上会被清掉。", "卸载 物语工坊");
            }
        }
    }
}
