// Instalador chico para compartir mods de un juego (lo arma Launcher Builder: «Crear .exe para compartir»).
// - NO trae el juego: solo los mods/configs que van dentro del .exe (zip anexado al final + trailer «LBSH»).
// - No descarga ni ejecuta nada: solo copia archivos dentro de la carpeta del juego que ya tiene el amigo (Steam).
// - Cada ruta se valida (sin «..», sin rutas absolutas, solo dentro de las carpetas que usa el cargador de mods).
// - Lo que había antes y se reemplaza se respalda; «Quitar mods» deja el juego como estaba.
// - No pide administrador (manifest asInvoker).
// Se compila con el csc.exe que trae Windows (.NET Framework 4.x, C# 5): ver build.cjs.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: System.Reflection.AssemblyTitle("Instalador de mods (Launcher Builder)")]
[assembly: System.Reflection.AssemblyProduct("Launcher Builder")]
[assembly: System.Reflection.AssemblyVersion("1.0.0.0")]
[assembly: System.Reflection.AssemblyFileVersion("1.0.0.0")]
[assembly: System.Reflection.AssemblyCompany("Launcher Builder")]
[assembly: System.Reflection.AssemblyDescription("Pone mods y configs sobre tu copia legal del juego (no incluye el juego).")]
[assembly: System.Reflection.AssemblyCopyright("Launcher Builder")]

namespace LbShare
{
    [DataContract]
    public class ShareMod
    {
        [DataMember(Name = "title")] public string Title;
        [DataMember(Name = "version")] public string Version;
    }

    [DataContract]
    public class ShareFile
    {
        [DataMember(Name = "path")] public string Path;
        [DataMember(Name = "sha256")] public string Sha256;
        [DataMember(Name = "size")] public long Size;
    }

    [DataContract]
    public class ShareInfo
    {
        [DataMember(Name = "format")] public int Format;
        [DataMember(Name = "id")] public string Id;
        [DataMember(Name = "name")] public string Name;
        [DataMember(Name = "version")] public string Version;
        [DataMember(Name = "author")] public string Author;
        [DataMember(Name = "gameId")] public string GameId;
        [DataMember(Name = "gameName")] public string GameName;
        [DataMember(Name = "appid")] public int AppId;
        [DataMember(Name = "exes")] public string[] Exes;
        [DataMember(Name = "layout")] public string Layout;
        /// <summary>MelonLoader: «il2cpp» o «mono» (la versión del juego del creador). Vacío = no importa.</summary>
        [DataMember(Name = "branch")] public string Branch;
        [DataMember(Name = "mods")] public ShareMod[] Mods;
        [DataMember(Name = "files")] public ShareFile[] Files;
    }

    /// <summary>Trozo de un archivo (el zip que va pegado al final del .exe), con Seek para ZipArchive.</summary>
    public class SubStream : Stream
    {
        private readonly Stream inner; private readonly long start; private readonly long length; private long pos;
        public SubStream(Stream inner, long start, long length) { this.inner = inner; this.start = start; this.length = length; }
        public override bool CanRead { get { return true; } }
        public override bool CanSeek { get { return true; } }
        public override bool CanWrite { get { return false; } }
        public override long Length { get { return length; } }
        public override long Position { get { return pos; } set { pos = value; } }
        public override void Flush() { }
        public override int Read(byte[] buffer, int offset, int count)
        {
            if (pos >= length) return 0;
            if (count > length - pos) count = (int)(length - pos);
            inner.Position = start + pos; int n = inner.Read(buffer, offset, count); pos += n; return n;
        }
        public override long Seek(long offset, SeekOrigin origin)
        {
            long p = origin == SeekOrigin.Begin ? offset : origin == SeekOrigin.Current ? pos + offset : length + offset;
            if (p < 0) throw new IOException("Seek antes del inicio."); pos = p; return pos;
        }
        public override void SetLength(long value) { throw new NotSupportedException(); }
        public override void Write(byte[] buffer, int offset, int count) { throw new NotSupportedException(); }
        protected override void Dispose(bool disposing) { if (disposing) inner.Dispose(); base.Dispose(disposing); }
    }

    public static class Txt
    {
        public static bool Es = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "es";
        public static string T(string es, string en) { return Es ? es : en; }
    }

    public class Payload : IDisposable
    {
        public ShareInfo Info; public ZipArchive Zip;
        private Payload() { }
        /// <summary>Lee el zip pegado al final de este .exe: [plantilla][zip][«LBSH»][versión u32][inicio del zip i64].</summary>
        public static Payload Open(string exePath)
        {
            FileStream fs = new FileStream(exePath, FileMode.Open, FileAccess.Read, FileShare.Read);
            try
            {
                if (fs.Length < 16) throw new InvalidDataException("sin datos");
                byte[] t = new byte[16]; fs.Position = fs.Length - 16; ReadAll(fs, t);
                if (t[0] != 'L' || t[1] != 'B' || t[2] != 'S' || t[3] != 'H') throw new InvalidDataException(Txt.T("Este .exe no trae mods (falta el paquete).", "This .exe has no mods inside."));
                uint ver = BitConverter.ToUInt32(t, 4); long start = BitConverter.ToInt64(t, 8);
                if (ver != 1) throw new InvalidDataException(Txt.T("Paquete de una versión más nueva: pide un .exe nuevo.", "Package from a newer version."));
                long len = fs.Length - 16 - start;
                if (start <= 0 || len <= 0) throw new InvalidDataException("paquete dañado");
                Payload p = new Payload();
                p.Zip = new ZipArchive(new SubStream(fs, start, len), ZipArchiveMode.Read);
                ZipArchiveEntry e = p.Zip.GetEntry("share.json");
                if (e == null) throw new InvalidDataException("falta share.json");
                using (Stream s = e.Open())
                    p.Info = (ShareInfo)new DataContractJsonSerializer(typeof(ShareInfo)).ReadObject(s);
                if (p.Info == null || p.Info.Format != 1 || p.Info.Files == null || !Regex.IsMatch(p.Info.Id ?? "", "^[a-z0-9][a-z0-9-]{0,60}$"))
                    throw new InvalidDataException("share.json no válido");
                return p;
            }
            catch { fs.Dispose(); throw; }
        }
        static void ReadAll(Stream s, byte[] b) { int o = 0; while (o < b.Length) { int n = s.Read(b, o, b.Length - o); if (n <= 0) throw new EndOfStreamException(); o += n; } }
        public void Dispose() { if (Zip != null) Zip.Dispose(); }
    }

    /// <summary>Encontrar el juego en Steam: registro → libraryfolders.vdf → appmanifest_&lt;appid&gt;.acf → common\&lt;installdir&gt;.</summary>
    public static class Steam
    {
        public static string Root(string overrideRoot)
        {
            if (!string.IsNullOrEmpty(overrideRoot)) return overrideRoot;
            try
            {
                using (RegistryKey k = Registry.CurrentUser.OpenSubKey(@"Software\Valve\Steam"))
                {
                    object v = k == null ? null : k.GetValue("SteamPath");
                    if (v != null && Directory.Exists(v.ToString())) return Path.GetFullPath(v.ToString());
                }
            }
            catch { }
            foreach (string p in new[] { @"C:\Program Files (x86)\Steam", @"C:\Program Files\Steam" }) if (Directory.Exists(p)) return p;
            return null;
        }
        public static List<string> Libraries(string root)
        {
            List<string> libs = new List<string>(); if (root == null) return libs; libs.Add(root);
            try
            {
                string vdf = File.ReadAllText(Path.Combine(root, @"steamapps\libraryfolders.vdf"));
                foreach (Match m in Regex.Matches(vdf, "\"path\"\\s+\"([^\"]+)\""))
                {
                    string p = m.Groups[1].Value.Replace(@"\\", @"\");
                    if (!libs.Exists(x => string.Equals(x.TrimEnd('\\'), p.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase))) libs.Add(p);
                }
            }
            catch { }
            return libs;
        }
        public static string FindGame(ShareInfo info, string overrideRoot)
        {
            if (info.AppId <= 0) return null;
            foreach (string lib in Libraries(Root(overrideRoot)))
            {
                try
                {
                    string acf = Path.Combine(lib, "steamapps", "appmanifest_" + info.AppId + ".acf");
                    if (!File.Exists(acf)) continue;
                    Match m = Regex.Match(File.ReadAllText(acf), "\"installdir\"\\s+\"([^\"]+)\"", RegexOptions.IgnoreCase);
                    if (!m.Success) continue;
                    string dir = Path.Combine(lib, "steamapps", "common", m.Groups[1].Value.Replace(@"\\", @"\"));
                    if (Installer.LooksLikeGame(info, dir)) return dir;
                }
                catch { }
            }
            return null;
        }
    }

    public class Installer
    {
        public const string StateDir = ".lb-share";
        readonly Payload p; readonly Action<string> log;
        public Installer(Payload p, Action<string> log) { this.p = p; this.log = log ?? (s => { }); }

        public static bool LooksLikeGame(ShareInfo info, string dir)
        {
            if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) return false;
            if (info.Exes == null || info.Exes.Length == 0) return false;
            foreach (string e in info.Exes) if (!string.IsNullOrEmpty(e) && e.IndexOfAny(new[] { '\\', '/', ':' }) < 0 && File.Exists(Path.Combine(dir, e))) return true;
            return false;
        }

        static readonly string[] Reserved = { "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9" };
        static readonly string[] BepRootFiles = { "winhttp.dll", "doorstop_config.ini", ".doorstop_version" };
        static readonly string[] MelonRootFiles = { "winhttp.dll", "version.dll" };
        static readonly string[] MelonDirs = { "MelonLoader", "Mods", "Plugins", "UserLibs", "UserData" };

        /// <summary>Versión de un juego de Unity: «il2cpp» (trae GameAssembly.dll), «mono» (trae *_Data/Managed/Assembly-CSharp.dll) o null.</summary>
        public static string GameBranch(string dir)
        {
            try
            {
                if (File.Exists(Path.Combine(dir, "GameAssembly.dll"))) return "il2cpp";
                foreach (string d in Directory.GetDirectories(dir, "*_Data"))
                    if (File.Exists(Path.Combine(d, "Managed", "Assembly-CSharp.dll"))) return "mono";
            }
            catch { }
            return null;
        }

        /// <summary>¿Puede ir este archivo en el juego? Solo dentro de las carpetas del cargador de mods (BepInEx, Mods…).</summary>
        public static bool Allowed(string layout, string[] parts)
        {
            if (layout == "bepinex")
            {
                if (parts.Length == 1) return Array.Exists(BepRootFiles, f => string.Equals(f, parts[0], StringComparison.OrdinalIgnoreCase));
                return string.Equals(parts[0], "BepInEx", StringComparison.OrdinalIgnoreCase);
            }
            if (layout == "mods") return parts.Length >= 2 && string.Equals(parts[0], "Mods", StringComparison.OrdinalIgnoreCase);
            if (layout == "melon")
            {
                if (parts.Length == 1) return Array.Exists(MelonRootFiles, f => string.Equals(f, parts[0], StringComparison.OrdinalIgnoreCase));
                return Array.Exists(MelonDirs, f => string.Equals(f, parts[0], StringComparison.OrdinalIgnoreCase));
            }
            return false;
        }

        /// <summary>Ruta final dentro del juego, o null si la ruta es peligrosa o no está permitida.</summary>
        public static string SafeTarget(string gameDir, string rel, string layout)
        {
            if (string.IsNullOrEmpty(rel) || rel.Length > 240) return null;
            rel = rel.Replace('\\', '/');
            if (rel.StartsWith("/") || rel.IndexOf(':') >= 0) return null;
            string[] parts = rel.Split('/');
            char[] bad = Path.GetInvalidFileNameChars();
            foreach (string part in parts)
            {
                if (part.Length == 0 || part == "." || part == ".." || part.IndexOfAny(bad) >= 0 || part.EndsWith(".") || part.EndsWith(" ")) return null;
                string stem = part.Split('.')[0].ToUpperInvariant();
                if (Array.IndexOf(Reserved, stem) >= 0) return null;
            }
            if (!Allowed(layout, parts)) return null;
            string root = Path.GetFullPath(gameDir).TrimEnd('\\') + "\\";
            string full = Path.GetFullPath(Path.Combine(root, rel.Replace('/', '\\')));
            if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase)) return null;
            // Una carpeta enlace (junction/symlink) podría sacar los archivos del juego: no se sigue.
            string d = Path.GetDirectoryName(full);
            while (d != null && d.Length >= root.Length - 1)
            {
                if (Directory.Exists(d) && (File.GetAttributes(d) & FileAttributes.ReparsePoint) != 0) return null;
                d = Path.GetDirectoryName(d);
            }
            if (File.Exists(full) && (File.GetAttributes(full) & FileAttributes.ReparsePoint) != 0) return null;
            return full;
        }

        public static string RunningExe(ShareInfo info)
        {
            if (info.Exes == null) return null;
            foreach (string e in info.Exes)
            {
                try { if (Process.GetProcessesByName(Path.GetFileNameWithoutExtension(e)).Length > 0) return e; } catch { }
            }
            return null;
        }

        static string Sha256(string file)
        {
            using (SHA256 h = SHA256.Create()) using (FileStream s = File.OpenRead(file))
            {
                byte[] b = h.ComputeHash(s); StringBuilder sb = new StringBuilder();
                foreach (byte x in b) sb.Append(x.ToString("x2")); return sb.ToString();
            }
        }

        public static string InstalledVersion(string gameDir, out string name)
        {
            name = null;
            try
            {
                string sd = Path.Combine(gameDir, StateDir); if (!Directory.Exists(sd)) return null;
                foreach (string d in Directory.GetDirectories(sd))
                {
                    string st = Path.Combine(d, "installed.txt"); if (!File.Exists(st)) continue;
                    string ver = null;
                    foreach (string line in File.ReadAllLines(st, Encoding.UTF8))
                    {
                        if (line.StartsWith("V\t")) ver = line.Substring(2);
                        if (line.StartsWith("N\t")) name = line.Substring(2);
                    }
                    return ver ?? "?";
                }
            }
            catch { }
            return null;
        }

        static string BranchName(string b) { return b == "mono" ? "Mono (alternate)" : "IL2CPP (normal)"; }

        class Entry { public char Kind; public string Rel; public Entry(char k, string r) { Kind = k; Rel = r; } }

        /// <summary>Pone los mods: quita antes lo de otro .exe compartido, revisa TODO antes de escribir y, si algo falla, deshace.</summary>
        public int Install(string gameDir)
        {
            ShareInfo info = p.Info;
            if (!LooksLikeGame(info, gameDir)) throw new Exception(Txt.T("Esa carpeta no es la de " + info.GameName + ".", "That folder is not " + info.GameName + "."));
            string run = RunningExe(info);
            if (run != null) throw new Exception(Txt.T("Cierra " + info.GameName + " antes de instalar.", "Close " + info.GameName + " first."));
            // MelonLoader: los mods de IL2CPP (versión normal) no cargan en la rama Mono («alternate» de Steam) ni al revés.
            string branch = GameBranch(gameDir);
            if (!string.IsNullOrEmpty(info.Branch) && branch != null && branch != info.Branch)
                throw new Exception(Txt.T("Estos mods son para la versión " + BranchName(info.Branch) + " de " + info.GameName + " y la tuya es " + BranchName(branch) +
                    ". En Steam: clic derecho en el juego → Propiedades → Betas, y elige " + (info.Branch == "mono" ? "«alternate»" : "«Ninguna»") + ".",
                    "These mods are for the " + BranchName(info.Branch) + " build of " + info.GameName + " and yours is " + BranchName(branch) + ". Change it in Steam → Properties → Betas."));

            // 1) Revisar todo antes de tocar nada.
            List<KeyValuePair<ShareFile, string>> plan = new List<KeyValuePair<ShareFile, string>>();
            foreach (ShareFile f in info.Files)
            {
                string target = SafeTarget(gameDir, f.Path, info.Layout);
                if (target == null) throw new Exception(Txt.T("Ruta no permitida en el paquete: ", "Path not allowed: ") + f.Path);
                if (p.Zip.GetEntry("files/" + f.Path.Replace('\\', '/')) == null) throw new Exception(Txt.T("Falta en el paquete: ", "Missing in package: ") + f.Path);
                if (!Regex.IsMatch(f.Sha256 ?? "", "^[0-9a-f]{64}$")) throw new Exception("sha256 no válido: " + f.Path);
                plan.Add(new KeyValuePair<ShareFile, string>(f, target));
            }

            // 2) Quitar lo que dejó un .exe compartido anterior (actualizar = quitar + poner).
            Uninstall(gameDir);

            string state = Path.Combine(gameDir, StateDir, info.Id);
            string backup = Path.Combine(state, "backup");
            List<Entry> done = new List<Entry>();
            try
            {
                Directory.CreateDirectory(state);
                int i = 0;
                foreach (KeyValuePair<ShareFile, string> kv in plan)
                {
                    ShareFile f = kv.Key; string target = kv.Value; string rel = f.Path.Replace('\\', '/');
                    log(string.Format("{0}/{1}  {2}", ++i, plan.Count, rel));
                    // Carpetas nuevas (para borrarlas al quitar si quedan vacías).
                    List<string> newDirs = new List<string>();
                    string d = Path.GetDirectoryName(target);
                    string rootFull = Path.GetFullPath(gameDir).TrimEnd('\\');
                    while (d != null && d.Length > rootFull.Length && !Directory.Exists(d)) { newDirs.Insert(0, d); d = Path.GetDirectoryName(d); }
                    foreach (string nd in newDirs) { Directory.CreateDirectory(nd); done.Add(new Entry('D', nd.Substring(rootFull.Length + 1).Replace('\\', '/'))); }

                    string part = target + ".lbpart";
                    using (Stream src = p.Zip.GetEntry("files/" + rel).Open()) using (FileStream dst = File.Create(part)) src.CopyTo(dst);
                    if (Sha256(part) != f.Sha256) { File.Delete(part); throw new Exception(Txt.T("Archivo dañado en el paquete: ", "Corrupted file: ") + rel); }
                    if (File.Exists(target))
                    {
                        string bk = Path.Combine(backup, rel.Replace('/', '\\'));
                        Directory.CreateDirectory(Path.GetDirectoryName(bk));
                        File.Copy(target, bk, true);
                        File.Copy(part, target, true); File.Delete(part);
                        done.Add(new Entry('B', rel));
                    }
                    else { File.Move(part, target); done.Add(new Entry('F', rel)); }
                }
                WriteState(state, done);
                return plan.Count;
            }
            catch
            {
                try { WriteState(state, done); Uninstall(gameDir); } catch { }
                throw;
            }
        }

        void WriteState(string state, List<Entry> done)
        {
            StringBuilder sb = new StringBuilder();
            sb.Append("V\t").Append(p.Info.Version).Append('\n');
            sb.Append("N\t").Append(p.Info.Name).Append('\n');
            sb.Append("L\t").Append(p.Info.Layout).Append('\n');
            foreach (Entry e in done) sb.Append(e.Kind).Append('\t').Append(e.Rel).Append('\n');
            Directory.CreateDirectory(state);
            File.WriteAllText(Path.Combine(state, "installed.txt"), sb.ToString(), new UTF8Encoding(false));
        }

        /// <summary>Quita lo que pusimos (y solo eso): borra los archivos nuevos, devuelve los respaldos y borra carpetas vacías nuestras.</summary>
        public static int Uninstall(string gameDir)
        {
            int n = 0; string sd = Path.Combine(gameDir, StateDir);
            if (!Directory.Exists(sd)) return 0;
            if ((File.GetAttributes(sd) & FileAttributes.ReparsePoint) != 0) throw new Exception("Carpeta de estado no válida.");
            foreach (string d in Directory.GetDirectories(sd))
            {
                string st = Path.Combine(d, "installed.txt");
                if (File.Exists(st))
                {
                    string[] lines = File.ReadAllLines(st, Encoding.UTF8); string layout = "";
                    foreach (string l in lines) if (l.StartsWith("L\t")) layout = l.Substring(2);
                    for (int i = lines.Length - 1; i >= 0; i--)
                    {
                        string l = lines[i]; if (l.Length < 3 || l[1] != '\t') continue;
                        char k = l[0]; string rel = l.Substring(2);
                        if (k == 'F' || k == 'B')
                        {
                            string target = SafeTarget(gameDir, rel, layout); if (target == null) continue;
                            if (k == 'F') { if (File.Exists(target)) { File.Delete(target); n++; } }
                            else
                            {
                                string bk = Path.Combine(d, "backup", rel.Replace('/', '\\'));
                                if (File.Exists(bk)) { File.Copy(bk, target, true); n++; }
                            }
                        }
                        else if (k == 'D')
                        {
                            string root = Path.GetFullPath(gameDir).TrimEnd('\\') + "\\";
                            string full = Path.GetFullPath(Path.Combine(root, rel.Replace('/', '\\')));
                            if (full.StartsWith(root, StringComparison.OrdinalIgnoreCase) && Directory.Exists(full) &&
                                (File.GetAttributes(full) & FileAttributes.ReparsePoint) == 0 && Directory.GetFileSystemEntries(full).Length == 0)
                                Directory.Delete(full);
                        }
                    }
                }
                Directory.Delete(d, true);
            }
            if (Directory.GetFileSystemEntries(sd).Length == 0) Directory.Delete(sd);
            return n;
        }
    }

    public class MainForm : Form
    {
        readonly Payload p; string gameDir; readonly string steamRoot;
        Label lblDir, lblStatus; Button btnInstall, btnRemove, btnPlay, btnDir; ProgressBar bar; ListBox list;

        public MainForm(Payload p, string gameDir, string steamRoot)
        {
            this.p = p; this.gameDir = gameDir; this.steamRoot = steamRoot;
            ShareInfo info = p.Info;
            Text = info.Name + " — " + info.GameName;
            Font = new Font("Segoe UI", 9.5f); AutoScaleMode = AutoScaleMode.Font;
            ClientSize = new Size(560, 470); FormBorderStyle = FormBorderStyle.FixedDialog; MaximizeBox = false; StartPosition = FormStartPosition.CenterScreen;
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            Label title = new Label { Text = info.Name + "  v" + info.Version, Font = new Font("Segoe UI", 14f, FontStyle.Bold), AutoSize = true, Location = new Point(16, 12) };
            Label sub = new Label { Text = Txt.T("Mods para ", "Mods for ") + info.GameName + (string.IsNullOrEmpty(info.Author) ? "" : Txt.T(" · de ", " · by ") + info.Author), AutoSize = true, Location = new Point(18, 44), ForeColor = Color.DimGray };
            Label legal = new Label
            {
                Text = Txt.T("Necesitas tener " + info.GameName + " comprado e instalado en Steam. Este .exe NO trae el juego: solo pone los mods en tu copia.",
                             "You need to own " + info.GameName + " on Steam. This .exe does NOT include the game: it only adds the mods to your copy."),
                Location = new Point(18, 68), Size = new Size(524, 36), ForeColor = Color.DarkGoldenrod
            };
            lblDir = new Label { Location = new Point(18, 108), Size = new Size(396, 36), AutoEllipsis = true };
            btnDir = new Button { Text = Txt.T("Cambiar carpeta…", "Change folder…"), Location = new Point(420, 108), Size = new Size(124, 30) };
            btnDir.Click += delegate { PickDir(); };
            Label lm = new Label { Text = Txt.T("Lo que trae:", "Included:"), AutoSize = true, Location = new Point(18, 148) };
            list = new ListBox { Location = new Point(18, 168), Size = new Size(526, 170), IntegralHeight = false };
            if (info.Mods != null) foreach (ShareMod m in info.Mods) list.Items.Add(m.Title + (string.IsNullOrEmpty(m.Version) ? "" : "  " + m.Version));
            bar = new ProgressBar { Location = new Point(18, 346), Size = new Size(526, 14), Maximum = Math.Max(1, info.Files.Length) };
            lblStatus = new Label { Location = new Point(18, 364), Size = new Size(526, 40) };
            btnInstall = new Button { Location = new Point(18, 414), Size = new Size(180, 38), Font = new Font("Segoe UI", 10f, FontStyle.Bold) };
            btnInstall.Click += delegate { Run(true); };
            btnRemove = new Button { Text = Txt.T("Quitar mods", "Remove mods"), Location = new Point(206, 414), Size = new Size(140, 38) };
            btnRemove.Click += delegate { Run(false); };
            btnPlay = new Button { Text = Txt.T("Jugar", "Play"), Location = new Point(404, 414), Size = new Size(140, 38) };
            btnPlay.Click += delegate { Play(); };
            Controls.AddRange(new Control[] { title, sub, legal, lblDir, btnDir, lm, list, bar, lblStatus, btnInstall, btnRemove, btnPlay });
            Refresh2();
        }

        void Refresh2()
        {
            ShareInfo info = p.Info; bool ok = Installer.LooksLikeGame(info, gameDir);
            lblDir.Text = ok ? Txt.T("Juego encontrado: ", "Game found: ") + gameDir
                             : Txt.T("No encontré " + info.GameName + " en Steam. Instálalo, o pulsa «Cambiar carpeta…».", "Couldn't find " + info.GameName + " in Steam. Install it or pick its folder.");
            lblDir.ForeColor = ok ? Color.DarkGreen : Color.Firebrick;
            string name = null; string ver = ok ? Installer.InstalledVersion(gameDir, out name) : null;
            btnInstall.Text = ver == null ? Txt.T("Instalar mods", "Install mods") : Txt.T("Actualizar / reinstalar", "Update / reinstall");
            btnInstall.Enabled = ok; btnRemove.Enabled = ok && ver != null; btnPlay.Enabled = ok && info.AppId > 0;
            if (ok && ver != null && string.IsNullOrEmpty(lblStatus.Text)) lblStatus.Text = Txt.T("Ya tienes instalado: ", "Installed: ") + name + " v" + ver;
        }

        void PickDir()
        {
            using (FolderBrowserDialog d = new FolderBrowserDialog { Description = Txt.T("Elige la carpeta de ", "Pick the folder of ") + p.Info.GameName + " (" + string.Join(", ", p.Info.Exes ?? new string[0]) + ")" })
            {
                if (d.ShowDialog(this) != DialogResult.OK) return;
                if (!Installer.LooksLikeGame(p.Info, d.SelectedPath)) { MessageBox.Show(this, Txt.T("Esa carpeta no tiene ", "That folder has no ") + string.Join(", ", p.Info.Exes ?? new string[0]), Text); return; }
                gameDir = d.SelectedPath; lblStatus.Text = ""; Refresh2();
            }
        }

        void Play()
        {
            if (p.Info.AppId > 0) try { Process.Start("steam://run/" + p.Info.AppId); } catch (Exception e) { MessageBox.Show(this, e.Message, Text); }
        }

        void Run(bool install)
        {
            if (!install && MessageBox.Show(this, Txt.T("¿Quitar los mods? El juego queda como estaba antes.", "Remove the mods? The game goes back to how it was."), Text, MessageBoxButtons.YesNo) != DialogResult.Yes) return;
            btnInstall.Enabled = btnRemove.Enabled = btnDir.Enabled = false; bar.Value = 0;
            string dir = gameDir; int count = 0;
            Thread t = new Thread(delegate ()
            {
                string msg; bool ok = true;
                try
                {
                    if (install)
                    {
                        count = new Installer(p, s => BeginInvoke(new Action(delegate { lblStatus.Text = s; if (bar.Value < bar.Maximum) bar.Value++; }))).Install(dir);
                        msg = Txt.T("¡Listo! " + count + " archivos puestos. Ya puedes pulsar «Jugar».", "Done! " + count + " files installed.");
                    }
                    else { count = Installer.Uninstall(dir); msg = Txt.T("Mods quitados. El juego quedó como antes.", "Mods removed."); }
                }
                catch (UnauthorizedAccessException) { ok = false; msg = Txt.T("Windows no dejó escribir en la carpeta del juego. Cierra el juego y prueba otra vez (o ejecuta como administrador solo si sigue fallando).", "Access denied writing to the game folder."); }
                catch (Exception e) { ok = false; msg = Txt.T("No se pudo: ", "Failed: ") + e.Message; }
                BeginInvoke(new Action(delegate
                {
                    lblStatus.Text = msg; lblStatus.ForeColor = ok ? Color.DarkGreen : Color.Firebrick; bar.Value = ok && install ? bar.Maximum : 0;
                    btnDir.Enabled = true; Refresh2();
                }));
            });
            t.IsBackground = true; t.Start();
        }
    }

    public static class Program
    {
        // Uso sin ventana (pruebas): --silent --install|--uninstall [--game-dir C:\...] [--steam-root C:\...] [--log archivo]
        [STAThread]
        public static int Main(string[] args)
        {
            bool silent = false, uninstall = false; string dir = null, steamRoot = null, logFile = null;
            for (int i = 0; i < args.Length; i++)
            {
                string a = args[i].ToLowerInvariant();
                if (a == "--silent") silent = true;
                else if (a == "--uninstall") uninstall = true;
                else if (a == "--install") uninstall = false;
                else if (a == "--game-dir" && i + 1 < args.Length) dir = args[++i];
                else if (a == "--steam-root" && i + 1 < args.Length) steamRoot = args[++i];
                else if (a == "--log" && i + 1 < args.Length) logFile = args[++i];
            }
            Action<string> log = s => { if (logFile != null) try { File.AppendAllText(logFile, s + Environment.NewLine, Encoding.UTF8); } catch { } };
            Payload p;
            try { p = Payload.Open(Application.ExecutablePath); }
            catch (Exception e)
            {
                log("ERROR " + e.Message);
                if (!silent) MessageBox.Show(e.Message, "Launcher Builder");
                return 2;
            }
            using (p)
            {
                if (dir == null) dir = Steam.FindGame(p.Info, steamRoot);
                if (silent)
                {
                    try
                    {
                        if (dir == null) throw new Exception("No encontré el juego.");
                        log("GAME " + dir);
                        int n = uninstall ? Installer.Uninstall(dir) : new Installer(p, log).Install(dir);
                        log("OK " + n); return 0;
                    }
                    catch (Exception e) { log("ERROR " + e.Message); return 1; }
                }
                Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new MainForm(p, dir, steamRoot));
                return 0;
            }
        }
    }
}
