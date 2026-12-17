// 物语工坊 / Monogatari Studio —— 卸载程序（C# 5 / .NET Framework 4，系统自带 csc.exe 编译）
// 装好后放在安装目录里（由安装程序复制过去），并登记到 HKCU 的卸载项里。
// 干的事：删桌面/开始菜单快捷方式 → 删注册表卸载项 → 延时删掉整个安装目录（含 data）。
// 支持：/silent 静默卸载（不给确认框，测试用）。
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
        foreach (string a in args)
        {
            if (string.Equals(a, "/silent", StringComparison.OrdinalIgnoreCase)) silent = true;
        }
        string dir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);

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
                "要卸载「物语工坊」吗？\r\n\r\n会把整个程序文件夹删掉：\r\n" + dir
                + "\r\n\r\n注意：文件夹里的 data 也会一起删（稿子、设定、书库、设置都在那里）。\r\n想留着的话请先备份！",
                "卸载 物语工坊", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2);
            if (r != DialogResult.Yes) return;
        }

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

        /* 自己还在这个目录里跑，等 1.5 秒再让 PowerShell 把整个目录删掉 */
        try
        {
            string ps = "Start-Sleep -Milliseconds 1500; Remove-Item -LiteralPath '" + dir.Replace("'", "''")
                + "' -Recurse -Force -ErrorAction SilentlyContinue";
            ProcessStartInfo psi = new ProcessStartInfo("powershell",
                "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command \"" + ps + "\"");
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            Process.Start(psi);
        }
        catch { }

        if (!silent) MessageBox.Show("卸载完成，程序文件夹马上会被清掉。", "卸载 物语工坊");
    }
}
