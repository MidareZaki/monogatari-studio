// 物语工坊 / Monogatari Studio —— 安装程序（C# 5 / .NET Framework 4，系统自带 csc.exe 编译）
// 由 scripts/build-installer.mjs 编译为「物语工坊安装程序.exe」，旁边带一个 payload/ 文件夹。
// 支持：/silent 静默安装；/dir=<路径> 指定安装目录（测试用）。
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;

static class Installer
{
    public const string ShortcutName = "物语工坊.lnk";
    public const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\MonogatariStudio";
    public const string AppVersion = "1.1";
    public static bool NoSys = false;   /* 测试用：/nosys 时不建快捷方式、不写注册表 */

    public static bool IsRunning()
    {
        try { return Process.GetProcessesByName("物语工坊").Length > 0; }
        catch { return false; }
    }

    static bool IsDataRel(string rel)
    {
        /* payload 里万一混进 data 也绝不覆盖用户数据 */
        return rel.Length == 4 && rel == "data" || rel.StartsWith("data\\");
    }

    static void CopyDir(string from, string to)
    {
        foreach (string d in Directory.GetDirectories(from, "*", SearchOption.AllDirectories))
        {
            string rel = d.Substring(from.Length).TrimStart('\\');
            if (IsDataRel(rel)) continue;
            Directory.CreateDirectory(Path.Combine(to, rel));
        }
        foreach (string f in Directory.GetFiles(from, "*", SearchOption.AllDirectories))
        {
            string rel = f.Substring(from.Length).TrimStart('\\');
            if (IsDataRel(rel)) continue;
            string dst = Path.Combine(to, rel);
            Directory.CreateDirectory(Path.GetDirectoryName(dst));
            File.Copy(f, dst, true);
        }
    }

    static long DirSize(string d)
    {
        long s = 0;
        try
        {
            foreach (string f in Directory.GetFiles(d, "*", SearchOption.AllDirectories))
            {
                try { s += new FileInfo(f).Length; } catch { }
            }
        }
        catch { }
        return s;
    }

    static void CreateShortcut(string lnk, string targetExe, string workDir)
    {
        try
        {
            Type t = Type.GetTypeFromProgID("WScript.Shell");
            object shell = Activator.CreateInstance(t);
            object sc = t.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { lnk });
            Type st = sc.GetType();
            st.InvokeMember("TargetPath", BindingFlags.SetProperty, null, sc, new object[] { targetExe });
            st.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, sc, new object[] { workDir });
            st.InvokeMember("IconLocation", BindingFlags.SetProperty, null, sc, new object[] { targetExe + ",0" });
            st.InvokeMember("Description", BindingFlags.SetProperty, null, sc, new object[] { "物语工坊 / Monogatari Studio" });
            st.InvokeMember("Save", BindingFlags.InvokeMethod, null, sc, null);
        }
        catch { }
    }

    public static void DoInstall(string payload, string target, bool desktopShortcut)
    {
        if (!Directory.Exists(payload)) throw new Exception("找不到安装文件（payload 文件夹）");
        if (IsRunning()) throw new Exception("物语工坊正在运行，请先把它关掉再安装");
        Directory.CreateDirectory(target);
        CopyDir(payload, target);

        /* 旧版本 exe 名（现在叫 物语工坊.exe）：升级时顺手清掉，避免残留两份程序 */
        try
        {
            string[] olds = new string[] { "WuyuStudio.exe", "WritingStudio.exe" };
            foreach (string old in olds)
            {
                string p = Path.Combine(target, old);
                if (File.Exists(p)) File.Delete(p);
            }
        }
        catch { }

        string appExe = Path.Combine(target, "物语工坊.exe");
        if (NoSys) return;
        if (desktopShortcut)
        {
            CreateShortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), ShortcutName),
                appExe, target);
        }
        CreateShortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), ShortcutName),
            appExe, target);

        using (RegistryKey k = Registry.CurrentUser.CreateSubKey(UninstallKey))
        {
            k.SetValue("DisplayName", "物语工坊");
            k.SetValue("DisplayVersion", AppVersion);
            k.SetValue("Publisher", "物语工坊");
            k.SetValue("InstallLocation", target);
            k.SetValue("DisplayIcon", appExe + ",0");
            k.SetValue("UninstallString", "\"" + Path.Combine(target, "卸载物语工坊.exe") + "\"");
            k.SetValue("NoModify", 1, RegistryValueKind.DWord);
            k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            try { k.SetValue("EstimatedSize", (int)(DirSize(target) / 1024), RegistryValueKind.DWord); }
            catch { }
        }
    }
}

class SetupForm : Form
{
    TextBox txtDir = new TextBox();
    CheckBox chkDesktop = new CheckBox();
    Button btnInstall = new Button();
    Button btnBrowse = new Button();
    Label lblState = new Label();
    string payload;

    public SetupForm(string payloadDir, string defaultDir)
    {
        payload = payloadDir;
        Text = "物语工坊 安装程序";
        ClientSize = new Size(540, 300);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        StartPosition = FormStartPosition.CenterScreen;
        MaximizeBox = false;
        MinimizeBox = false;
        Font = new Font("Microsoft YaHei UI", 9F);
        try { Icon = System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath); }
        catch { }

        Label t = new Label();
        t.Text = "物语工坊 / Monogatari Studio";
        t.Font = new Font("Microsoft YaHei UI", 15F, FontStyle.Bold);
        t.SetBounds(24, 16, 490, 34);
        Controls.Add(t);

        Label s = new Label();
        s.Text = "本地优先的写作工坊：阅读、日常、连载、设定四个模式，不联网，稿子与设定都在本机。\r\n"
            + "点「开始安装」装到下面的文件夹，会建开始菜单和桌面快捷方式，之后能在「应用和功能」里卸载。";
        s.SetBounds(24, 54, 494, 44);
        Controls.Add(s);

        Label d = new Label();
        d.Text = "安装到：";
        d.SetBounds(24, 112, 60, 22);
        Controls.Add(d);

        txtDir.SetBounds(88, 110, 336, 24);
        txtDir.Text = defaultDir;
        Controls.Add(txtDir);

        btnBrowse.Text = "浏览…";
        btnBrowse.SetBounds(432, 109, 82, 26);
        btnBrowse.Click += delegate
        {
            using (FolderBrowserDialog fb = new FolderBrowserDialog())
            {
                fb.Description = "选一个安装文件夹";
                try { fb.SelectedPath = txtDir.Text; } catch { }
                if (fb.ShowDialog(this) == DialogResult.OK) txtDir.Text = fb.SelectedPath;
            }
        };
        Controls.Add(btnBrowse);

        chkDesktop.Text = "创建桌面快捷方式";
        chkDesktop.Checked = true;
        chkDesktop.SetBounds(88, 142, 220, 22);
        Controls.Add(chkDesktop);

        lblState.SetBounds(24, 176, 494, 40);
        lblState.Text = "";
        lblState.ForeColor = Color.DimGray;
        Controls.Add(lblState);

        btnInstall.Text = "开始安装";
        btnInstall.SetBounds(340, 246, 96, 30);
        btnInstall.Click += DoInstallClick;
        Controls.Add(btnInstall);

        Button btnClose = new Button();
        btnClose.Text = "退出";
        btnClose.SetBounds(442, 246, 76, 30);
        btnClose.Click += delegate { Close(); };
        Controls.Add(btnClose);
    }

    void DoInstallClick(object sender, EventArgs e)
    {
        string target = txtDir.Text.Trim().Trim('"');
        if (target.Length == 0)
        {
            MessageBox.Show(this, "请先填一个安装文件夹", "物语工坊 安装程序");
            return;
        }
        if (File.Exists(Path.Combine(target, "物语工坊.exe")) || Directory.Exists(Path.Combine(target, "data")))
        {
            DialogResult dr = MessageBox.Show(this,
                "这个文件夹里已经有物语工坊，或者有旧的 data（稿子、设定、书库、设置）。\r\n\r\n"
                + "继续会覆盖程序文件（升级到新版本），你的 data 会原样保留，不会被覆盖。\r\n继续安装吗？",
                "物语工坊 安装程序", MessageBoxButtons.YesNo, MessageBoxIcon.Question);
            if (dr != DialogResult.Yes) return;
        }
        try
        {
            btnInstall.Enabled = false;
            lblState.Text = "正在安装，稍等…";
            Application.DoEvents();
            Installer.DoInstall(payload, target, chkDesktop.Checked);
            lblState.Text = "安装完成：" + target;
            MessageBox.Show(this,
                "装好了！\r\n开始菜单 / 桌面 里都有「物语工坊」，双击就能打开。\r\n"
                + "你的稿子与设置（data）不会被覆盖。\r\n"
                + "以后想卸载：设置 → 应用 → 安装的应用 → 物语工坊 → 卸载（或开始菜单里那个卸载）。",
                "物语工坊 安装程序");
        }
        catch (Exception ex)
        {
            btnInstall.Enabled = true;
            lblState.Text = "";
            MessageBox.Show(this, "安装失败：" + ex.Message, "物语工坊 安装程序");
        }
    }
}

static class SetupProgram
{
    [STAThread]
    static void Main(string[] args)
    {
        bool silent = false;
        string dirArg = null;
        foreach (string a in args)
        {
            if (string.Equals(a, "/silent", StringComparison.OrdinalIgnoreCase)) silent = true;
            if (string.Equals(a, "/nosys", StringComparison.OrdinalIgnoreCase)) Installer.NoSys = true;
            if (a.StartsWith("/dir=", StringComparison.OrdinalIgnoreCase)) dirArg = a.Substring(5).Trim('"');
        }
        string exeDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
        string payload = Path.Combine(exeDir, "payload");
        string defDir = dirArg != null ? dirArg
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "MonogatariStudio");

        if (silent)
        {
            try { Installer.DoInstall(payload, defDir, true); }
            catch (Exception ex)
            {
                string log = Path.Combine(Path.GetTempPath(), "ws-setup-error.log");
                try { File.WriteAllText(log, ex.ToString()); } catch { }
                Environment.Exit(1);
            }
            return;
        }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new SetupForm(payload, defDir));
    }
}
